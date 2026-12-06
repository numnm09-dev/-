const $=i=>document.getElementById(i),DAY=864e5,INT=[0,1,2,4,8,16],NEW=10;
let W=[],P={},Q=[],cur=0,shown=false;
try{P=JSON.parse(localStorage.getItem("prog")||"{}")}catch(e){}
const save=()=>{try{localStorage.setItem("prog",JSON.stringify(P))}catch(e){}};
const esc=s=>String(s||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const vsc=v=>/natural|neural|enhanced|premium|online|google|samantha|daniel|siri/i.test(v.name)?2:0;
function tts(t,l,cb){if(!("speechSynthesis"in window)){cb&&cb();return}speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang=l;u.rate=.9;
const voices=speechSynthesis.getVoices().filter(x=>x.lang.replace("_","-").toLowerCase().startsWith(l.toLowerCase().split("-")[0]));const v=voices.sort((a,b)=>((b.lang.toLowerCase()==l.toLowerCase())?4:0)+vsc(b)-(((a.lang.toLowerCase()==l.toLowerCase())?4:0)+vsc(a)))[0];if(v)u.voice=v;u.onend=u.onerror=()=>cb&&cb();speechSynthesis.speak(u)}
function say(id,l){const w=W.find(x=>x.id==id);tts(w.en,l)}
function explain(id){const w=W.find(x=>x.id==id);const q=[[w.en,"en-US"],[w.explain_ar||w.ar,"ar-EG"],[w.ex,"en-US"],[w.ex_ar,"ar-EG"]];(function n(i){if(i<q.length)tts(q[i][0],q[i][1],()=>n(i+1))})(0)}
function stats(){$("s1").textContent=W.length;$("s2").textContent=Object.values(P).filter(p=>p.b>=3).length;$("s3").textContent=due().length}
const due=()=>W.filter(w=>P[w.id]&&P[w.id].d<=Date.now());
function build(){Q=[...due(),...W.filter(w=>!P[w.id]).slice(0,NEW)];cur=0;shown=false;study()}
function study(){const s=$("study");stats();
if(cur>=Q.length){s.innerHTML='<div class="box cardx"><div class="w">🎉</div><p>خلصت جلسة اليوم! ارجع بكرة للمراجعة.</p><button class="p" onclick="build()">جلسة جديدة</button></div>';return}
const w=Q[cur];s.innerHTML=`<div class="box cardx"><div class="note">${cur+1} / ${Q.length} · ${esc(w.topic_ar)}</div><div class="w">${esc(w.en)}</div>
<div class="row"><button onclick="say('${w.id}','en-US')">🔊 US</button><button onclick="say('${w.id}','en-GB')">🔊 UK</button><button onclick="explain('${w.id}')">🎭 شرح بالصوت</button></div>
${shown?`<div class="ar">${esc(w.ar)}</div><div class="ex">${esc(w.ex)}</div><div class="exar">${esc(w.ex_ar)}</div>${w.mnemonic?`<div class="tip">💡 ${esc(w.mnemonic)}</div>`:""}${w.explain_ar?`<div class="tip">${esc(w.explain_ar)}</div>`:""}
<div class="row"><button class="bad" onclick="rate(0)">😅 لسه</button><button class="good" onclick="rate(1)">😎 عرفتها</button></div>`:`<div class="row"><button class="p" onclick="shown=true;study()">إظهار الإجابة</button></div>`}</div>`}
function rate(ok){const w=Q[cur],p=P[w.id]||{b:0};if(ok){p.b=Math.min(5,p.b+1);p.d=Date.now()+INT[p.b]*DAY}else{p.b=1;p.d=Date.now()+6e5;Q.push(w)}P[w.id]=p;save();cur++;shown=false;study()}
function list(){const q=$("q").value.trim().toLowerCase(),t=$("tp").value;
$("ls").innerHTML=W.filter(w=>(!t||w.topic==t)&&(!q||w.en.toLowerCase().includes(q)||w.ar.includes(q))).slice(0,200).map(w=>`<div class="box"><b dir="ltr" style="display:block;font-size:20px">${esc(w.en)}</b><div class="ar" style="font-size:17px">${esc(w.ar)}</div><div class="ex">${esc(w.ex)}</div>
<div class="row"><button onclick="say('${w.id}','en-US')">🔊</button><button onclick="explain('${w.id}')">🎭</button></div></div>`).join("")||'<div class="box">لا نتائج.</div>'}
function tab(n){$("study").hidden=n!=1;$("list").hidden=n!=2;$("t1").className=n==1?"p":"";$("t2").className=n==2?"p":""}
$("t1").onclick=()=>tab(1);$("t2").onclick=()=>{tab(2);list()};["q","tp"].forEach(i=>$(i).oninput=list);
$("th").onclick=()=>{const d=document.documentElement,x=d.dataset.theme||(matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light");d.dataset.theme=x=="dark"?"light":"dark"};
fetch("words.json").then(r=>r.json()).then(d=>{W=d;const T=[...new Map(W.map(w=>[w.topic,w.topic_ar]))];
$("tp").innerHTML='<option value="">كل المواضيع</option>'+T.map(([e,a])=>`<option value="${esc(e)}">${esc(a)}</option>`).join("");build()}).catch(()=>{$("study").innerHTML='<div class="box">تعذر تحميل words.json. شغّل الموقع عبر خادم (README).</div>'});
