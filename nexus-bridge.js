/* Phoenix Nexus — commercial handoff, independent of Phoenix ONE. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const PAGE=25;
let page=0, rows=[], current=new Map(), prepared=null, busy=false, ready=false, known=false, seq=0;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const leadId=l=>String(l?.id||'');
const canSend=()=>['gestor','comercial'].includes(v93Profile?.role);
const noContact=l=>typeof v92HasOptout==='function'&&v92HasOptout(l);
const source=l=>getOrigemTexto(l)||l.origem||'Sem origem';
function msg(s,kind='info'){const el=$('nexusNotice');el.textContent=s;el.dataset.kind=kind;}
async function token(){const {data,error}=await sb.auth.getSession();if(error||!data?.session?.access_token)throw Error('Sessão expirada. Entre novamente.');return data.session.access_token}
async function api(method,body,ids=[]){
 const r=await fetch('/api/lead-bridge'+(method==='GET'?'?ids='+encodeURIComponent(ids.join(',')):''),{method,headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(data.error||'Bridge indisponível ('+r.status+').');
 return data;
}
function setSources(){
 const el=$('nexusSource'),prev=el.value,items=[...new Set(todosLeads.map(source))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 el.innerHTML='<option value="">Todas as origens</option>'+items.map(s=>'<option value="'+esc(s)+'">'+esc(s)+'</option>').join('');
 if(items.includes(prev))el.value=prev;
}
function list(){
 const q=norm($('nexusSearch').value),src=$('nexusSource').value;
 return todosLeads.filter(l=>leadId(l)&&(!src||source(l)===src)&&(!q||norm([l.nome,l.email,l.telefone,l.cnpj,l.interesse,l.campanha,source(l)].join(' ')).includes(q))).sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));
}
function statusOf(l){const s=current.get(leadId(l));if(noContact(l))return ['Restrição de contato','blocked'];if(!known)return ['A consultar','neutral'];return {sent:['Integrado','sent'],sending:['Em processamento','pending'],uncertain:['Conferir destino','blocked'],failed:['Rejeitado','blocked']}[s?.status]||['Não enviado','neutral']}
function table(){
 $('nexusTotal').textContent=String(todosLeads.length);
 const today=new Date().toDateString();$('nexusToday').textContent=String(todosLeads.filter(l=>new Date(l.created_at).toDateString()===today).length);
 $('nexusPageSent').textContent=known?String(rows.filter(l=>current.get(leadId(l))?.status==='sent').length):'—';
 $('nexusRows').innerHTML=rows.length?rows.map(l=>{
  const id=leadId(l),s=current.get(id),[label,cls]=statusOf(l),blocked=noContact(l)||['sent','sending','uncertain'].includes(s?.status),selected=prepared?.id===id;
  const date=l.created_at?new Date(l.created_at).toLocaleString('pt-BR'):'—';
  return '<tr><td><strong>'+esc(l.nome||'Sem nome')+'</strong><small>'+esc(l.email||l.telefone||'Sem contato')+'</small></td><td><strong>'+esc(source(l))+'</strong><small>'+esc(l.campanha||'—')+'</small></td><td>'+esc(getInteresse(l)||'—')+'</td><td>'+esc(date)+'</td><td><span class="nexus-status '+cls+'">'+esc(label)+'</span>'+(s?.remote_id?'<small>ID: '+esc(s.remote_id)+'</small>':'')+'</td><td><div class="nexus-actions"><button type="button" class="nexus-ghost" data-nexus-pdf="'+esc(id)+'" '+(busy?'disabled':'')+'>'+(selected?'Reabrir PDF':'Revisar PDF')+'</button><button type="button" class="nexus-send" data-nexus-send="'+esc(id)+'" '+(!ready||!known||blocked||busy||!canSend()?'disabled':'')+'>'+(s?.status==='sent'?'Enviado':'Enviar + PDF')+'</button></div></td></tr>';
 }).join(''):'<tr><td colspan="6" class="empty">Nenhum lead nesta seleção.</td></tr>';
}
async function render(){
 if($('nexusView').hidden)return;
 const generation=++seq;const all=list();const pages=Math.max(1,Math.ceil(all.length/PAGE));page=Math.min(page,pages-1);rows=all.slice(page*PAGE,(page+1)*PAGE);known=false;ready=false;current=new Map();
 $('nexusPagination').textContent='Página '+(page+1)+' de '+pages+' · '+all.length+' leads';$('nexusPrev').disabled=page===0;$('nexusNext').disabled=page>=pages-1;table();
 if(!canSend()){msg('Seu perfil pode consultar a base e revisar PDFs. O envio requer perfil gestor ou comercial.');return}
 msg('Consultando integração...');
 try{const data=await api('GET',null,rows.map(leadId));if(generation!==seq)return;known=true;ready=data.ready===true;current=new Map((data.rows||[]).map(r=>[r.lead_id,r]));msg(ready?'Bridge habilitada. Revise a ficha antes de encaminhar.':'Bridge preparada, mas desativada até a validação das credenciais e do contrato da API.');}
 catch(e){if(generation!==seq)return;msg(e.message+' O envio permanece bloqueado.','warn')}
 if(generation===seq)table();
}
function open(){window.setPainelV7('base');$('universalBaseView').hidden=true;$('nexusView').hidden=false;$('v7TabBase').classList.remove('active');$('nexusTab').classList.add('active');setSources();render();}
function close(){$('nexusView').hidden=true;$('nexusTab').classList.remove('active');prepared=null;++seq;}
function find(id){return todosLeads.find(l=>leadId(l)===id)}
function preview(blob,id,win){const url=URL.createObjectURL(blob);if(win&&!win.closed){win.location.href=url;}else{const a=document.createElement('a');a.href=url;a.download='Phoenix_Ficha_'+id+'.pdf';a.click()}setTimeout(()=>URL.revokeObjectURL(url),120000)}
async function review(id){
 if(busy)return;
 const lead=find(id);if(!lead)return;
 const win=window.open('about:blank','_blank');if(win)win.opener=null;
 if(prepared?.id===id){preview(prepared.blob,id,win);return}
 busy=true;prepared=null;table();msg('Preparando ficha da campanha...');
 try{const blob=await window.phx10Projects.bridgePdf(lead);if(!(blob instanceof Blob)||!blob.size)throw Error('Não foi possível gerar a ficha.');
 prepared={id,blob};preview(blob,id,win);msg('Confira o PDF e os dados autorizados. Depois clique em Enviar + PDF.');}
 catch(e){if(win&&!win.closed)win.close();msg(e.message,'warn')}
 finally{busy=false;table()}
}
async function send(id){
 if(busy||!ready||!known||!canSend())return;
 const lead=find(id);if(!lead||noContact(lead))return;
 if(prepared?.id!==id){await review(id);return}
 if(!window.confirm('Confirma que revisou a ficha de '+(lead.nome||'este lead')+' e que os dados podem ser compartilhados com o sistema de gestão para a finalidade comercial?'))return;
 busy=true;table();msg('Encaminhando lead e PDF...');
 try{const pdf=prepared.blob;if(pdf.size>2800000)throw Error('Ficha acima de 2,8 MB. Reduza o PDF antes de enviar.');
 const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(pdf)});
 const data=await api('POST',{lead_id:id,pdf_base64:base64,reviewed:true});
 prepared=null;await render();msg('Cadastro e PDF confirmados pelo destino. ID: '+data.remote_id,'ok');
 }catch(e){await render();msg(e.message,'warn')}
 finally{busy=false;table()}
}
$('nexusTab').addEventListener('click',open);
document.querySelector('.v7-tabs')?.addEventListener('click',e=>{if(e.target.closest('button')&&e.target.closest('button').id!=='nexusTab')close()},true);
$('nexusSearch').addEventListener('input',()=>{page=0;render()});
$('nexusSource').addEventListener('change',()=>{page=0;render()});
$('nexusPrev').addEventListener('click',()=>{page--;render()});
$('nexusNext').addEventListener('click',()=>{page++;render()});
$('nexusRefresh').addEventListener('click',async()=>{await carregarLeads(true);setSources();render()});
$('nexusRows').addEventListener('click',e=>{const p=e.target.closest('[data-nexus-pdf]'),s=e.target.closest('[data-nexus-send]');if(p)review(p.dataset.nexusPdf);if(s)send(s.dataset.nexusSend)});
const old=window.setPainelV7;window.setPainelV7=function(view){close();return old(view)};
const originalLogout=window.sair;window.sair=function(){close();return originalLogout()};
window.PhoenixNexus={open,refresh:()=>{if(!$('nexusView').hidden){setSources();render()}}};
})();
