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
// In-app confirmation: no window.confirm or browser alert.
const confirmationStyle=document.createElement('style');confirmationStyle.id='nexus-confirm-style';
confirmationStyle.textContent=`
#nxConfirmDialog{box-sizing:border-box;width:min(460px,calc(100vw - 32px));max-width:100%;border:1px solid #d6e2ea;border-radius:19px;padding:0;overflow:hidden;color:#15334a;background:#fff;box-shadow:0 24px 90px #071f3850;font-family:inherit;margin:auto}
#nxConfirmDialog::backdrop{background:rgba(8,29,48,.58);backdrop-filter:blur(3px)}
#nxConfirmDialog .nx-confirm-body{padding:25px 25px 20px}
#nxConfirmDialog .nx-confirm-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:17px}
#nxConfirmDialog .nx-confirm-icon{height:48px;width:48px;border-radius:14px;display:grid;place-items:center;background:#e3f1f4;color:#176178}
#nxConfirmDialog[data-tone=danger] .nx-confirm-icon{background:#fcebec;color:#b13e45}
#nxConfirmDialog .nx-confirm-icon svg{width:24px;height:24px}
#nxConfirmDialog .nx-confirm-brand{margin-left:auto;font-size:.62rem;font-weight:800;letter-spacing:.13em;color:#60788c}
#nxConfirmDialog .nx-confirm-close{width:32px;height:32px;background:#f4f7f9;border:1px solid #e0e8ee;border-radius:8px;color:#526b7d;font-size:20px;cursor:pointer;line-height:1}
#nxConfirmDialog h2{font-size:1.25rem;font-weight:750;letter-spacing:-.025em;margin:0 0 10px;line-height:1.3;color:#102c47}
#nxConfirmDialog p{font-size:.86rem;line-height:1.55;color:#526a7b;margin:0}
#nxConfirmDialog .nx-confirm-record{margin:16px 0;padding:13px 15px;border:1px solid #dce7ed;background:#f6f9fb;border-radius:10px;display:grid;gap:4px;overflow-wrap:anywhere}
#nxConfirmDialog .nx-confirm-record small{font-size:.64rem;letter-spacing:.1em;font-weight:750;color:#637c90}
#nxConfirmDialog .nx-confirm-record strong{font-size:.92rem;color:#16394f}
#nxConfirmDialog .nx-confirm-record span{font-size:.75rem;color:#60788b}
#nxConfirmDialog .nx-confirm-footer{padding:16px 25px;display:flex;gap:9px;justify-content:flex-end;border-top:1px solid #e1e8ed;background:#f8fafb;flex-wrap:wrap}
#nxConfirmDialog .nx-confirm-footer button{font:inherit;font-size:.82rem;font-weight:700;border:1px solid #d0dfe7;border-radius:9px;padding:11px 15px;min-height:42px;cursor:pointer;background:white;color:#36576b}
#nxConfirmDialog .nx-confirm-footer button[data-confirm]{background:#0d536b;color:#fff;border-color:#0d536b}
#nxConfirmDialog[data-tone=danger] .nx-confirm-footer button[data-confirm]{background:#aa3641;border-color:#aa3641}
#nxConfirmDialog button:focus-visible{outline:3px solid #3c91ad;outline-offset:3px}
@media(max-width:480px){#nxConfirmDialog .nx-confirm-body{padding:20px}#nxConfirmDialog .nx-confirm-footer{padding:14px 20px}#nxConfirmDialog .nx-confirm-footer button{flex:1}}
`;document.head.appendChild(confirmationStyle);
const confirmDialog=document.createElement('dialog');
confirmDialog.id='nxConfirmDialog';confirmDialog.setAttribute('aria-labelledby','nxConfirmTitle');confirmDialog.setAttribute('aria-describedby','nxConfirmMessage');
confirmDialog.innerHTML='<div class="nx-confirm-body"><div class="nx-confirm-top"><span class="nx-confirm-icon" id="nxConfirmIcon" aria-hidden="true"></span><span class="nx-confirm-brand">PHOENIX NEXUS</span><button type="button" class="nx-confirm-close" data-cancel aria-label="Fechar confirmação">×</button></div><h2 id="nxConfirmTitle"></h2><p id="nxConfirmMessage"></p><div class="nx-confirm-record"><small>LEAD SELECIONADO</small><strong id="nxConfirmLead"></strong><span id="nxConfirmOrigin"></span></div><p id="nxConfirmNote"></p></div><div class="nx-confirm-footer"><button type="button" data-cancel autofocus>Cancelar</button><button type="button" data-confirm id="nxConfirmAction">Confirmar</button></div>';
document.body.appendChild(confirmDialog);
let confirmResolve=null;
function settleConfirm(value){
 if(!confirmResolve)return;
 const resolve=confirmResolve;confirmResolve=null;
 if(confirmDialog.open)confirmDialog.close();
 resolve(value);
}
confirmDialog.querySelectorAll('[data-cancel]').forEach(el=>el.addEventListener('click',()=>settleConfirm(false)));
confirmDialog.querySelector('[data-confirm]').addEventListener('click',()=>settleConfirm(true));
confirmDialog.addEventListener('cancel',e=>{e.preventDefault();settleConfirm(false)});
confirmDialog.addEventListener('close',()=>{if(!confirmDialog.open)settleConfirm(false)});
function confirmInNexus({lead,title,message,note,action,tone='normal',kind}){
 if(confirmResolve)return Promise.resolve(false);
 confirmDialog.dataset.tone=tone;
 $('nxConfirmTitle').textContent=title;$('nxConfirmMessage').textContent=message;
 $('nxConfirmLead').textContent=lead.nome||'Cadastro sem nome';$('nxConfirmOrigin').textContent=source(lead);
 $('nxConfirmNote').textContent=note;$('nxConfirmAction').textContent=action;
 const paths={trash:'<path d="M3 6h18M9 6V4h6v2M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',restore:'<path d="M3 12a9 9 0 1 1 2.6 6.4M3 12V5M3 12h7"/>',send:'<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>'};
 $('nxConfirmIcon').innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+paths[kind]+'</svg>';
 return new Promise(resolve=>{confirmResolve=resolve;try{confirmDialog.showModal();confirmDialog.querySelector('.nx-confirm-footer [data-cancel]').focus()}catch{settleConfirm(false)}});
}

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
 const lead=find(id);
 if(!await confirmInNexus(restore?{lead,title:'Restaurar lead?',message:'Este cadastro voltará à lista de leads ativos.',note:'A ficha original continuará disponível.',action:'Restaurar lead',kind:'restore'}:{lead,title:'Mover lead para a lixeira?',message:'O cadastro será retirado da lista de leads ativos.',note:'Você poderá restaurá-lo a qualquer momento. A ficha e o cadastro original serão preservados. Registros já enviados ao sistema de gestão não serão excluídos.',action:'Mover para a lixeira',tone:'danger',kind:'trash'}))return;
 if(busy||!archiveKnown||!canArchive()||!find(id)||archived(id)!==restore||$('nexusView').hidden)return;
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
function close(){settleConfirm(false);closeComplement();archiveRows=new Map();archiveKnown=false;trashMode=false;rows=[];$('nexusView').hidden=true;$('nexusTab').classList.remove('active');prepared=null;++seq;}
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
 if(!await confirmInNexus({lead,title:'Encaminhar lead e PDF?',message:'Confirme que você revisou a ficha original e que os dados podem ser compartilhados para a finalidade comercial.',note:'O envio só será considerado concluído após a confirmação do sistema de gestão.',action:'Confirmar envio',kind:'send'}))return;
 if(busy||!ready||!known||!canSend()||!archiveKnown||archived(id)||prepared?.id!==id||$('nexusView').hidden||!find(id)||noContact(find(id)))return;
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
