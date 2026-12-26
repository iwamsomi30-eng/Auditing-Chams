const esc=s=>String(s??'').replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
function go(v,s){$('acct').hidden=true;$('dash').hidden=v!=='dash';$('audit').hidden=v!=='audit';document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.v===v&&b.dataset.s===s));
if(s!==undefined)(s==='list'?$('side'):document.querySelectorAll('#form article:not(.x)')[s]).scrollIntoView();else scrollTo(0,0)}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>go(b.dataset.v,b.dataset.s));
function dash(){const rows=all.map(a=>{const c=calc(a).res.map(r=>r.c),P=a.pumps||[],full=P.length&&P.every(p=>p.m1&&p.m2),M=full?P.reduce((s,p)=>s+(+p.m2)-(+p.m1)-(+p.test||0),0):null,R=a.issued&&a.kabla&&a.pending?+a.issued-+a.kabla+ +a.pending:null;
return{a,M,R,v:M!==null&&R!==null?M-R:null,s:c.includes('R')?'R':c.includes('Y')?'Y':c.length?'G':''}});
const done=all.filter(a=>a.hali==='Completed').length;
$('cards').innerHTML=[['Stations Audited',new Set(all.map(a=>a.kituo.trim().toLowerCase())).size,'#0a63e6'],['Completed Audits',done,'#12a150'],['Ongoing Audits',all.length-done,'#e8a100'],['Pending Actions',all.reduce((n,a)=>n+(a.actions?a.actions.filter(x=>x.status!=='Verified').length:a.hatua&&a.hali!=='Completed'?1:0),0),'#dc2626']].map(([t,n,c])=>`<div class="card" style="border-color:${c}">${t}<b>${n}</b></div>`).join('');
const ch=rows.filter(r=>r.v!==null).slice(-4),max=Math.max(1,...ch.flatMap(r=>[r.M,r.R]));
$('chart').innerHTML=ch.length?'<small>Blue: pumps. Green: GIMIS.</small>'+ch.map(r=>`<div>${esc(r.a.kituo)}: ${r.M} / ${r.R} L</div><div class="bar" style="width:${Math.max(0,r.M)/max*100}%;background:#0a63e6"></div><div class="bar" style="width:${Math.max(0,r.R)/max*100}%;background:#12a150"></div>`).join(''):'No data yet.';
const top=rows.filter(r=>r.s).sort((x,y)=>'RYG'.indexOf(x.s)-'RYG'.indexOf(y.s)||Math.abs(y.v||0)-Math.abs(x.v||0)).slice(0,5);
$('risk').innerHTML='<table><tr><th>Station</th><th>Sales variance (L)</th><th>Status</th></tr>'+top.map(r=>`<tr><td>${esc(r.a.kituo)}</td><td>${r.v??'-'}</td><td class="r ${r.s}">${{R:'Critical',Y:'Warning',G:'OK'}[r.s]}</td></tr>`).join('')+'</table>';
const n=rows.filter(r=>r.s).length,ok=rows.filter(r=>r.s==='G').length,pc=n?Math.round(ok/n*100):0;
$('sum').innerHTML=`<div class="donut" style="background:conic-gradient(#12a150 ${pc}%,#dde5f3 0)"><span>${pc}%</span></div><p>Green audits: ${ok} of ${n}</p>`;
$('acts').innerHTML=all.flatMap(a=>(a.log||[]).slice(-1).map(l=>[+a.id,a.kituo,l.split(' (')[0]])).sort((x,y)=>y[0]-x[0]).slice(0,5).map(x=>`<p><b>${esc(x[1])}</b><br>${esc(x[2])}</p>`).join('')||'No activity yet.';
$('gal').textContent='';all.flatMap(a=>a.pics||[]).slice(-6).forEach(s=>{const i=new Image();i.src=s;i.alt='Evidence';$('gal').append(i)})}
const oldList=list;list=async()=>{await oldList();dash()};
setInterval(()=>$('clock').textContent=new Date().toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}),1000);
const cap=window.Capacitor;
if(cap&&cap.isNativePlatform()){$('print').onclick=()=>$('msg').textContent='Printing is not yet available on Android; use Windows.';
$('exp').onclick=async()=>{try{const data=await backup();if(!data)return;const{Filesystem,Share}=cap.Plugins,f=await Filesystem.writeFile({path:'champs-backup.json',data,directory:'CACHE',encoding:'utf8'});await Share.share({files:[f.uri]})}catch(e){$('msg').textContent='Backup failed: '+e.message}}}
$('q').oninput=e=>{const t=e.target.value.toLowerCase();if(t)go('audit');[...$('list').children].forEach((b,i)=>b.hidden=!b.textContent.toLowerCase().includes(t))};
$('ver').textContent='v'+window.CFG.version;
