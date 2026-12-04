/* Phoenix Nexus — commercial handoff, independent of Phoenix ONE. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const PAGE=25;
let page=0, rows=[], current=new Map(), prepared=null, busy=false, ready=false, known=false, seq=0, bridgeState='loading', checkedAt=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const leadId=l=>String(l?.id||'');
const canSend=()=>['gestor','comercial'].includes(v93Profile?.role);
const canArchive=()=>v93Profile?.active===true&&v93Profile?.role==='gestor';
let archiveRows=new Map(),archiveKnown=false,trashMode=false;
const archived=id=>archiveRows.get(String(id))?.archived===true;
function archiveMsg(message,kind='info'){const el=$('nexusArchiveNotice');el.textContent=message;el.dataset.kind=kind;}
function archiveModeUI(){
 $('nexusActiveView').classList.toggle('active',!trashMode);$('nexusTrashView').classList.toggle('active',trashMode);
 $('nexusActiveView').setAttribute('aria-pressed',String(!trashMode));$('nexusTrashView').setAttribute('aria-pressed',String(trashMode));
 $('nexusActiveCount').textContent=archiveKnown?String(todosLeads.filter(l=>!archived(leadId(l))).length):'—';
 $('nexusTrashCount').textContent=archiveKnown?String(todosLeads.filter(l=>archived(leadId(l))).length):'—';
}
async function readArchive(){
 const result=new Map();let offset=0;
 for(let i=0;i<100;i++){
 const {data,error}=await sb.from('phoenix_nexus_lead_archive_state').select('lead_id,archived,changed_at,changed_by').eq('archived',true).order('lead_id',{ascending:true}).range(offset,offset+499);
 if(error)throw error;for(const row of data||[])result.set(String(row.lead_id),row);
 if(!data||data.length<500)return result;offset+=500;
 }
 throw Error('Limite de consulta da lixeira atingido.');
}
async function changeArchive(id,restore){
 if(busy||!archiveKnown||!canArchive()||!find(id)||archived(id)!==restore)return;
 const lead=find(id);const name=lead.nome||'este cadastro';
 if(!window.confirm(restore?'Restaurar '+name+' para os leads ativos?':'Mover '+name+' para a Lixeira? A ficha e o cadastro original serão preservados. Isso não exclui registros já encaminhados ao sistema de gestão.'))return;
 busy=true;prepared=null;table();archiveMsg(restore?'Restaurando...':'Movendo para a lixeira...');
 let changed=false;
 try{
 const {error}=await sb.from('phoenix_nexus_lead_archive_events').insert({lead_id:id,archived:!restore});
 if(error)throw error;changed=true;
 await render();
 if(archiveKnown)archiveMsg(restore?'Lead restaurado com sucesso.':'Lead movido para a Lixeira.','ok');
 else archiveMsg('Alteração registrada, mas a consulta do estado falhou. Atualize o painel.','warn');
 }catch(e){archiveMsg(changed?'Alteração registrada; atualize para confirmar.':'Não foi possível alterar o lead. '+String(e?.message||e),'warn')}
 finally{busy=false;if(!$('nexusView').hidden)table()}
}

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
 const q=norm($('nexusSearch').value),src=$('nexusSource').value,priority=$('nexusPriority').value,start=$('nexusDateStart').value,end=$('nexusDateEnd').value;
 const day=l=>{const d=new Date(l.created_at);return l.created_at&&Number.isFinite(d.getTime())?d.toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}):''};
 return todosLeads.filter(l=>leadId(l)&&(!archiveKnown?!trashMode:archived(leadId(l))===trashMode)&&(!src||source(l)===src)&&(!priority||norm(getPrioridadeComercial(l))===priority)&&(!start||day(l)&&day(l)>=start)&&(!end||day(l)&&day(l)<=end)&&(!q||norm([l.nome,l.email,l.telefone,l.cnpj,l.interesse,l.campanha,l.segmento,l.placa,source(l)].join(' ')).includes(q))).sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));
}
function statusOf(l){const s=current.get(leadId(l));if(archiveKnown&&archived(leadId(l)))return ['Na lixeira','blocked'];if(noContact(l))return ['Restrição de contato','blocked'];if(!known)return ['A consultar','neutral'];return {sent:['Integrado','sent'],sending:['Em processamento','pending'],uncertain:['Conferir destino','blocked'],failed:['Rejeitado','blocked']}[s?.status]||['Não enviado','neutral']}
function integration(){
 const put=(id,value)=>{const el=$(id);if(el)el.textContent=value};
 const states={loading:['Consultando','pending'],disabled:['Aguardando configuração','neutral'],configured:['Envio habilitado','pending'],error:['Consulta indisponível','blocked'],restricted:['Acesso restrito','neutral']};
 const [label,cls]=states[bridgeState]||states.loading;
 const chip=$('nexusBridgeChip');if(chip){chip.textContent=label;chip.className='nexus-status '+cls}
 put('nexusBridgeApi',bridgeState==='configured'?'Configurada':bridgeState==='disabled'?'Pendente':bridgeState==='error'?'Indisponível':'Não verificada');
 put('nexusBridgeMode','Manual');
 put('nexusBridgeLocal',known?'Auditoria acessível':'Não confirmada');
 put('nexusBridgePdf','Ficha original');
 put('nexusBridgeId',known?'Retorno previsto':'Não verificado');
 put('nexusBridgeChecked',checkedAt?'Última consulta: '+checkedAt.toLocaleString('pt-BR'):'Ainda não consultada');
 const log=[...current.values()],sent=log.filter(r=>r.status==='sent'),pending=log.filter(r=>['sending','uncertain'].includes(r.status)),failed=log.filter(r=>r.status==='failed');
 put('nexusBridgeLogs',known?pending.length+' em conferência':'—');
 put('nexusBridgeCounts',known?sent.length+' enviados · '+failed.length+' rejeitados nesta página':'Sem confirmação da auditoria');
 const dates=sent.map(r=>r.sent_at).filter(Boolean).sort().reverse();
 put('nexusBridgeLast',dates.length?'Último confirmado na página: '+new Date(dates[0]).toLocaleString('pt-BR'):'Nenhum envio confirmado nesta página');
}
function table(){
 integration();
 archiveModeUI();
 const active=archiveKnown?todosLeads.filter(l=>!archived(leadId(l))):[];
 $('nexusTotal').textContent=archiveKnown?String(active.length):'—';
 const today=new Date().toDateString();$('nexusToday').textContent=archiveKnown?String(active.filter(l=>new Date(l.created_at).toDateString()===today).length):'—';
 $('nexusPageSent').textContent=known?String(rows.filter(l=>current.get(leadId(l))?.status==='sent').length):'—';
 $('nexusRows').innerHTML=rows.length?rows.map(l=>{
  const id=leadId(l),s=current.get(id),[label,cls]=statusOf(l),blocked=!archiveKnown||archived(id)||noContact(l)||['sent','sending','uncertain'].includes(s?.status),selected=prepared?.id===id;
  const date=l.created_at?new Date(l.created_at).toLocaleString('pt-BR'):'—';
  const moved=archiveRows.get(id);const trashAction=canArchive()&&archiveKnown?'<button type="button" class="nexus-archive-action'+(trashMode?' restore':'')+'" data-nexus-archive="'+esc(id)+'" '+(busy?'disabled':'')+'>'+(trashMode?'Restaurar':'Excluir')+'</button>':'';
  return '<tr><td><strong>'+esc(l.nome||'Sem nome')+'</strong><small>'+esc(l.email||l.telefone||'Sem contato')+'</small></td><td><strong>'+esc(source(l))+'</strong><small>'+esc(l.campanha||'—')+'</small></td><td>'+esc(getInteresse(l)||'—')+'<small>'+esc(getPrioridadeComercial(l)||'')+'</small></td><td>'+esc(date)+'</td><td><span class="nexus-status '+cls+'">'+esc(label)+'</span>'+(s?.remote_id?'<small>ID: '+esc(s.remote_id)+'</small>':'')+(trashMode&&moved?.changed_at?'<small>Excluído em '+esc(new Date(moved.changed_at).toLocaleString('pt-BR'))+'</small>':'')+'</td><td><div class="nexus-actions"><button type="button" class="nexus-ghost" data-nexus-ficha="'+esc(id)+'" '+(busy?'disabled':'')+'>Ficha</button><button type="button" class="nexus-ghost" data-nexus-pdf="'+esc(id)+'" '+(busy?'disabled':'')+'>'+(selected?'Reabrir PDF':'Revisar PDF')+'</button><button type="button" class="nexus-send" data-nexus-send="'+esc(id)+'" '+(!ready||!known||blocked||busy||!canSend()?'disabled':'')+'>'+(s?.status==='sent'?'Enviado':'Enviar + PDF')+'</button>'+trashAction+'</div></td></tr>';
 }).join(''):'<tr><td colspan="6" class="empty">Nenhum lead nesta seleção.</td></tr>';
}
async function render(){
 if($('nexusView').hidden)return;
 const generation=++seq;archiveKnown=false;archiveMsg('Consultando a lixeira...');table();
 try{const states=await readArchive();if(generation!==seq)return;archiveRows=states;archiveKnown=true;archiveMsg(canArchive()?'Exclusão reversível · acesso de gestor':'Exclusão e restauração reservadas ao gestor.');}
 catch(e){if(generation!==seq)return;archiveRows=new Map();archiveMsg('Lixeira indisponível. Lista sem filtro de exclusão; envio e exclusão bloqueados.','warn');}
 const all=list();const pages=Math.max(1,Math.ceil(all.length/PAGE));page=Math.min(page,pages-1);rows=all.slice(page*PAGE,(page+1)*PAGE);known=false;ready=false;current=new Map();bridgeState='loading';checkedAt=null;
 $('nexusPagination').textContent='Página '+(page+1)+' de '+pages+' · '+all.length+' leads';$('nexusPrev').disabled=page===0;$('nexusNext').disabled=page>=pages-1;table();
 if(!canSend()){bridgeState='restricted';integration();msg('Seu perfil pode consultar a base e revisar PDFs. O envio requer perfil gestor ou comercial.');return}
 msg('Consultando integração...');
 try{const data=await api('GET',null,rows.map(leadId));if(generation!==seq)return;known=true;ready=data.ready===true;bridgeState=ready?'configured':'disabled';checkedAt=new Date();current=new Map((data.rows||[]).map(r=>[r.lead_id,r]));msg(ready?'Bridge habilitada. Revise a ficha antes de encaminhar.':'Bridge preparada, mas desativada até a validação das credenciais e do contrato da API.');}
 catch(e){if(generation!==seq)return;bridgeState='error';msg(e.message+' O envio permanece bloqueado.','warn')}
 if(generation===seq)table();
}
function open(){window.setPainelV7('base');$('universalBaseView').hidden=true;$('nexusView').hidden=false;$('v7TabBase').classList.remove('active');$('nexusTab').classList.add('active');setSources();render();}
function close(){closeComplement();archiveRows=new Map();archiveKnown=false;trashMode=false;rows=[];$('nexusView').hidden=true;$('nexusTab').classList.remove('active');prepared=null;++seq;}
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
 if(busy||!ready||!known||!canSend()||!archiveKnown||archived(id))return;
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
$('nexusActiveView').addEventListener('click',()=>{if(busy)return;trashMode=false;page=0;render()});
$('nexusTrashView').addEventListener('click',()=>{if(busy)return;trashMode=true;page=0;render()});
document.querySelector('.v7-tabs')?.addEventListener('click',e=>{if(e.target.closest('button')&&e.target.closest('button').id!=='nexusTab')close()},true);
$('nexusSearch').addEventListener('input',()=>{page=0;render()});
$('nexusSource').addEventListener('change',()=>{page=0;render()});
['nexusPriority','nexusDateStart','nexusDateEnd'].forEach(id=>$(id).addEventListener('change',()=>{page=0;render()}));
$('nexusClear').addEventListener('click',()=>{['nexusSearch','nexusSource','nexusPriority','nexusDateStart','nexusDateEnd'].forEach(id=>$(id).value='');page=0;render()});
const auxiliary={experience:'experienceView',novblue:'novBlueAdm',talent:'ptView'};
function closeComplement(reset=true){
 window.PXExperience?.close();
 window.PhoenixTalentRH?.inline(false);
 for(const id of Object.values(auxiliary)){const el=$(id);if(el)el.hidden=true;}
 if($('novBlueDetail')){$('novBlueDetail').hidden=true;$('novBlueDetail').textContent=''}
 if($('novBlueTableBody'))$('novBlueTableBody').textContent='';
 if($('pxeRows'))$('pxeRows').textContent='';
 if(reset){$('nexusRecordSource').value='';$('nexusComplement').open=false;}
}
function selectComplement(){
 const value=$('nexusRecordSource').value;closeComplement(false);
 if(value==='projects') {window.setPainelV7('projects');return;}
 const el=$(auxiliary[value]);if(!el)return;
 $('nexusRecordHost').appendChild(el);el.hidden=false;
 if(value==='experience')window.PXExperience?.open();
 if(value==='novblue')window.phoenixNovBlue?.refresh();
 if(value==='talent')window.PhoenixTalentRH?.inline(true);
}
$('nexusRecordSource').addEventListener('change',selectComplement);
$('nexusComplement').addEventListener('toggle',()=>{if(!$('nexusComplement').open)closeComplement(false);else if($('nexusRecordSource').value)selectComplement()});
$('nexusPrev').addEventListener('click',()=>{page--;render()});
$('nexusNext').addEventListener('click',()=>{page++;render()});
$('nexusRefresh').addEventListener('click',async()=>{await carregarLeads(true);setSources();render()});
$('nexusRows').addEventListener('click',e=>{const p=e.target.closest('[data-nexus-pdf]'),s=e.target.closest('[data-nexus-send]'),f=e.target.closest('[data-nexus-ficha]');if(f&&!busy){const lead=find(f.dataset.nexusFicha);if(lead)window.abrirLeadV7(getLeadKeyV7(lead))}const a=e.target.closest('[data-nexus-archive]');if(a)changeArchive(a.dataset.nexusArchive,trashMode);if(p)review(p.dataset.nexusPdf);if(s)send(s.dataset.nexusSend)});
$('nexusFichaShortcut')?.addEventListener('click',()=>window.setPainelV7('projects'));
$('nexusBridgeRefresh')?.addEventListener('click',()=>render());
$('nexusBridgeLogLink')?.addEventListener('click',()=>$('nexusLeadWorkspace')?.scrollIntoView({behavior:'smooth',block:'start'}));
$('headerRefreshBtn')?.addEventListener('click',async()=>{if(!$('nexusView').hidden){await new Promise(resolve=>{const el=$('headerRefreshBtn');if(!el.disabled)return resolve();const observer=new MutationObserver(()=>{if(!el.disabled){observer.disconnect();resolve()}});observer.observe(el,{attributes:true,attributeFilter:['disabled']});setTimeout(()=>{observer.disconnect();resolve()},15000)});if(!$('nexusView').hidden){setSources();render()}}});
const old=window.setPainelV7;window.setPainelV7=function(view){close();return old(view)};
const originalLogout=window.sair;window.sair=function(){close();return originalLogout()};
window.PhoenixNexus={open,refresh:()=>{if(!$('nexusView').hidden){setSources();render()}}};
})();
