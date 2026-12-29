const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {compare,read}=require('../compare.js');
const cue='1\n00:00:00,000 --> 00:00:02,000\nPrivate';
const bad=cue+'\n\n2\n00:00:01,800 --> 00:00:02,300\nFirst light';
const fixed=bad.replace('01,800','02,000').replace('02,300','03,000');
test('counts overlap on both cues without counting the fast cue twice',()=>{
 const r=compare(bad,fixed,12,true);
 assert.match(r,/Flagged cues  2 → 0/);
 assert.match(r,/Overlap  2 → 0/);
 assert.match(r,/Reading speed  1 → 0/);
 assert.doesNotMatch(r,/Private|First light|00:00/);
});
test('missing blocks and revised threshold',()=>{
 assert.match(compare(bad,cue,12,false),/구간 수 변경/);
 assert.match(compare(bad,fixed,10,false),/확인 필요  2 → 1/);
 assert.match(compare(cue,'bad',12,true),/Timestamp format  0 → 1/);
 for(const n of [0,81,1.5,NaN])assert.throws(()=>compare(bad,fixed,n,true));
});
test('rejects invalid encoding, empty or oversized files',async()=>{
 await assert.rejects(read(new Blob([Uint8Array.of(255)])));
 await assert.rejects(read(new Blob([])));
 await assert.rejects(read({size:2000001}));
 assert.throws(()=>compare(cue,'\0',12,true));
});
for(const lang of ['en','ko']) test(lang+' page with local files, copy, reset and stale read',async()=>{
 const html=fs.readFileSync(lang==='en'?'check-en.html':'check.html','utf8');
 const els={};let copied;
 for(const [,id] of html.matchAll(/ id="([^"]+)"/g)){
  assert.ok(!(id in els));
  els[id]={files:[],setAttribute(){},addEventListener(evt,fn){this.listener=fn}};
 }
 els.limit.value='12';
 const ctx=vm.createContext({Blob,TextDecoder,URLSearchParams,location:{search:""},navigator:{clipboard:{writeText:s=>copied=s}},document:{documentElement:{lang},getElementById:id=>els[id]}});
 for(const [,src,body] of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g))
  vm.runInContext(src?fs.readFileSync(src,'utf8'):body,ctx);
 const click=id=>els['cmp-'+id].onclick(), report=els['cmp-report'];
 click('example');assert.match(report.textContent,/2 → 0/);
 await click('run');assert.equal(report.hidden,true);
 const original=els['cmp-a'], revision=els['cmp-b'];
 const fix=els['cmp-fix'],status=els['cmp-status'];
 assert.equal(fix.href,'#cmp-a');
 original.files=[new Blob([bad])];
 for(const [input,reason] of [
   [undefined,/Choose a file|선택하세요/],
   [new Blob([' ']),/Empty|빈 파일/],
   [new Blob([Uint8Array.of(255)]),/UTF-8/],
   [{size:2000001},/2 ?MB/],
   [new Blob([(cue+'\n\n').repeat(10001)]),/10,000|1만/]
 ]){
   revision.files=[input];await click('run');
   assert.match(status.textContent,reason);
   assert.match(status.textContent,/Revision|수정본/);
   assert.doesNotMatch(status.textContent,/Private/);
   assert.equal(fix.href,'#cmp-b');
   assert.equal(els['diff-status'].textContent,'');
   assert.equal(els['cmp-copy'].disabled,true);
 }
 revision.files=[new Blob(['invalid timestamp'])];await click('run');
 assert.equal(fix.hidden,true);
 assert.match(report.textContent,/Timestamp format  0 → 1|시간 형식  0 → 1/);
 els.limit.value='1.5';await click('example');
 assert.equal(fix.href,'#limit');
 assert.equal(original.files.length,1);
 els.limit.value='12';els.limit.listener();assert.equal(fix.hidden,true);
 original.files=[new Blob([bad])];revision.files=[new Blob([fixed])];
 await click('run');await click('copy');assert.match(copied,/2 → 0/);assert.ok(!copied.includes('Private'));
 els.limit.listener();assert.ok(els['cmp-copy'].disabled);
 let release;
 original.files=[{size:10,arrayBuffer:()=>new Promise(resolve=>release=resolve)}];
 const pending=click('run');revision.onchange();release(await new Blob([bad]).arrayBuffer());await pending;
 assert.equal(report.hidden,true);assert.equal(report.textContent,'');
 click('reset');assert.equal(original.value,'');
});
for(const lang of ['ko','en']) test(lang+' single-file reads preserve newer edits and results',async()=>{
 const html=fs.readFileSync(lang==='en'?'check-en.html':'check.html','utf8');
 const els={};
 for(const [,id] of html.matchAll(/ id="([^"]+)"/g))
   els[id]={files:[],addEventListener(){},setAttribute(){}};
 els.limit.value='12';
 const ctx=vm.createContext({TextDecoder,URLSearchParams,location:{search:''},
   document:{documentElement:{lang},getElementById:id=>els[id]}});
 for(const [,src,body] of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g))
   vm.runInContext(src?fs.readFileSync(src,'utf8'):body,ctx);
 const {file,source,out,run}=els;
 const load=f=>{file.files=[f];return file.onchange()};
 const sample=source.value;
 assert.ok(sample.length>0);
 let resolve,reject;
 const slow={size:20,arrayBuffer:()=>new Promise((ok,fail)=>{resolve=ok;reject=fail})};
 const first=load(slow);
 assert.equal(run.disabled,true);
 source.value=cue;source.oninput();run.onclick();
 assert.equal(run.disabled,false);
 const report=out.textContent;
 resolve(await new Blob([bad]).arrayBuffer());await first;
 assert.equal(source.value,cue);assert.equal(out.textContent,report);
 for(const action of ['clear','demo','replace']){
   const pending=load(slow);
   if(action==='replace')await load(new Blob([fixed]));
   else els[action].onclick();
   const saved=out.textContent;
   reject(Error('Private'));await pending;
   assert.equal(out.textContent,saved);
   assert.equal(source.value,action==='clear'?'':action==='demo'?sample:fixed);
 }
 for(const invalid of [new Blob(['  ']),new Blob(['\0']),new Blob(['\uFFFD']),new Blob([Uint8Array.of(255)]),{size:2000001}]){
   await load(invalid);
   assert.equal(source.value,fixed);assert.equal(run.disabled,false);
   assert.match(out.textContent,/unchanged|유지/);
   assert.doesNotMatch(out.textContent,/Private/);
 }
});
test('timeline uses one scale across revisions and preserves long SRT times',()=>{
 const {layout}=require('../compare.js');
 const span={start:'25:00:00,001',end:'25:00:03,001',gaps:[['25:00:01,000','25:00:01,120',120]]};
 const result=layout([{stage:0,before:span,after:null,type:'removed'},
   {stage:1,before:null,after:span,type:'added'}]);
 assert.equal(result.low,90000001);
 assert.equal(result.high,90003001);
 assert.deepEqual(result.lanes.map(l=>l.map(b=>b.index)),[[0],[],[],[1]]);
 assert.deepEqual(result.lanes[0][0].gaps,[[90001000,90001120]]);
});
test('repeated hits cycle stacked changes without selecting empty space',()=>{
 const {hit}=require('../compare.js');
 const bars=[{index:3,x:10,right:44},{index:6,x:25,right:50}];
 assert.equal(hit(bars,30,-1),3);
 assert.equal(hit(bars,30,3),6);
 assert.equal(hit(bars,30,6),3);
 assert.equal(hit(bars,10,6),3);
 assert.equal(hit(bars,55,3),-1);
});
test('seek accepts elapsed SRT hours, fractional seconds and both separators',()=>{
 const {parseTime}=require('../compare.js');
 assert.equal(parseTime('25:00:00,120'),90000120);
 assert.equal(parseTime('25:00:00.12'),90000120);
 assert.equal(parseTime('0:00:00'),0);
 for(const bad of ['','00:60:00','00:00:60','00:00:01.0000','-00:00:03'])assert.equal(parseTime(bad),null);
});
test('zoom and drag stay inside changed time bounds',()=>{
 const {viewport}=require('../compare.js');
 const bounds={low:200,high:5000};
 assert.deepEqual(viewport(bounds,400,9000),bounds);
 assert.deepEqual(viewport(bounds,-3,500),{low:200,high:700});
 assert.deepEqual(viewport(bounds,6000,500),{low:4500,high:5000});
 assert.deepEqual(viewport(bounds,2500,200),{low:2400,high:2600});
});
test('filter preserves report indexes and pending navigation wraps once',()=>{
 const {matches,advance}=require('../compare.js');
 const rows=['text','review','both','review'].map(type=>({type}));
 const indices=matches(rows,'review');
 assert.deepEqual(indices,[1,3]);
 assert.equal(advance(indices,-1,-1),3);
 assert.equal(advance(indices,3,1),1);
 assert.equal(advance(indices,1,1,new Set([3])),1);
 assert.equal(advance(indices,1,1,new Set([1,3])),-1);
 assert.equal(advance(matches(rows,'split'),-1,1),-1);
});
test('overview density counts only entries in filter, once per report index',()=>{
 const {density}=require('../compare.js');
 assert.deepEqual([...density([50,60,61,149],[0,1,3],{low:50,high:150},4)],[2,0,0,1]);
});
const {reviewKey,decodeReview,handoff}=require('../compare.js');
test('review fingerprint binds ordered sources, view and timeline, independent of filenames',async()=>{
 const base=await reviewKey(['A','B'],'all',[]);
 for(const args of [[['B','A'],'all',[]],[['A','B','C'],'all',[]],
   [['A','B'],'review',[]],[['A','B'],'all',[{}]],[['A','B\n'],'all',[]]])
   assert.notEqual(await reviewKey(...args),base);
 assert.equal(await reviewKey(['A','B'],'all',[]),base);
});
test('restore replays history in edit order, including reversals, discards unrelated fields',()=>{
 const event={index:0,status:'approved',note:'<b>text</b>',at:10};
 const saved={version:1,key:'k',current:0,events:[event,{...event,status:'fix',at:5,other:true}]};
 const result=decodeReview(JSON.stringify(saved),'k',1);
 assert.deepEqual(result.events[0],event);
 assert.deepEqual(result.latest.get(0),{...event,status:'fix',at:5});
});
test('restore rejects mismatched, malformed and out of bounds decisions atomically',()=>{
 const event={index:0,status:'pending',note:'ok',at:1};
 const doc={key:'k',version:1,current:-1,events:[event]};
 for(const edit of [{index:-1},{index:1},{index:0.5},{note:'x'.repeat(501)},{note:[]},{at:-1},{status:'constructor'}])
   assert.throws(()=>decodeReview(JSON.stringify({...doc,events:[event,{...event,...edit}]}),'k',1));
 for(const edit of [{key:'other'},{current:1},{version:2},{events:null}])
   assert.throws(()=>decodeReview(JSON.stringify({...doc,...edit}),'k',1));
 assert.throws(()=>decodeReview('{','k',1));
});
test('team text includes open decisions and timing but never event notes, names or dialogue',()=>{
 const states=['pending','approved','hold','reviewed','fix'];
 const labels=Object.fromEntries(states.map(s=>[s,s]));
 const latest=new Map(states.map((status,i)=>[i,{status,note:'private'}]));
 const items=states.map(()=>({stage:1,before:null,after:{start:'A',end:'B',text:'private'},name:'private'}));
 const todo=handoff(items,latest,labels,true,true,'review');
 assert.match(todo,/Review ranges only · 3/);
 assert.match(todo,/#5 · Stage 2 · fix · — → A – B/);
 assert.doesNotMatch(todo,/private|approved|reviewed/);
 assert.doesNotMatch(handoff(items,latest,labels,false,false),/private/);
 assert.match(handoff(items,latest,labels,false,false),/전체 변경 · 5/);
});
const {repairPlan,renderRepair}=require('../compare.js');
test('repair normalizes known timestamp variants and indexes without touching dialogue',()=>{
 const src='9\r\n0:00:00.1-->00:00:01.23\r\nA  B\r\nC\r\n\r\n00:00:03,000 --> 00:00:04,000\r\n다음';
 const plan=repairPlan(src);
 assert.equal(renderRepair(plan),'1\n00:00:00,100 --> 00:00:01,230\nA  B\nC\n\n2\n00:00:03,000 --> 00:00:04,000\n다음');
 for(const r of plan.rows)r.selected.clear();
 assert.equal(renderRepair(plan),src.replaceAll('\r',''));
});
test('space cleanup keeps intentional line breaks and markup intact',()=>{
 const plan=repairPlan(cue.replace('Private','<i>A  B</i>\n  한  글  ')+'\n\n\n'+cue);
 assert.ok(plan.rows[0].changes.includes('space'));
 plan.rows[0].selected.add('space');
 assert.ok(renderRepair(plan).includes('<i>A  B</i>\n한 글\n\n2\n'));
 plan.rows[1].selected.delete('number');
 assert.ok(renderRepair(plan).includes('<i>A  B</i>\n한 글\n\n1\n'));
 assert.equal(plan.ordered,false);
});
test('overlap and short duration are opt in and bounded by the next cue',()=>{
 const plan=repairPlan(bad+'\n\n3\n00:00:02,600 --> 00:00:03,000\nEnd');
 assert.deepEqual(plan.rows.map(r=>r.changes),[['trim'],['extend'],[]]);
 assert.match(renderRepair(plan),/02,000/);
 plan.rows[0].selected.add('trim');
 assert.match(renderRepair(plan),/01,800\nPrivate/);
 assert.match(renderRepair(plan),/02,300/);
 plan.rows[1].selected.add('extend');
 assert.match(renderRepair(plan),/02,600\nFirst/);
 assert.equal(renderRepair(repairPlan(renderRepair(plan))),renderRepair(plan));
});
test('do not guess missing boundaries, bad time, empty text, invalid durations or very short trims',()=>{
 for(const src of ['',cue.replace('00:00','00:61'),cue.replace('02,000','00,000'),cue.replace('Private',''),bad.replace('\n\n','\n'),cue+'\0'])
   assert.throws(()=>repairPlan(src));
 assert.ok(!repairPlan(bad.replace('01,800','00,200')).rows[0].changes.includes('trim'));
 assert.ok(!repairPlan(bad.replace('01,800','00,000')).rows[0].changes.includes('trim'));
});
test('review requests match only fully contained final-side cues',()=>{
 const requests=[{start:'00:00:01,800',end:'00:00:02,300'}];
 assert.deepEqual(repairPlan(bad,requests).rows.map(r=>r.requested),[false,true]);
});
test('10,000 entries retain content and duration beyond 24 hours',()=>{
 const src=Array.from({length:10000},(_,i)=>cue.replace(/^1/,String(i+1)).replaceAll('00:00:','25:00:')).join('\n\n');
 const plan=repairPlan(src);
 assert.equal(renderRepair(plan)===src,true);
 assert.throws(()=>repairPlan(src+'\n\n'+cue));
});
const {playbackIndex,playingAt,playbackLines,cueEnd,loopRange,frameTime}=require('../compare.js');
test('player switches timing on the same index, start inclusive and end exclusive',()=>{
 const {rows}=repairPlan(bad+'\n\n3\n00:00:04,000 --> 00:00:05,000\nEnd');
 const index=playbackIndex(rows);
 const ids=(ms,edited)=>playingAt(index,ms,edited).map(r=>r.n);
 assert.deepEqual(ids(1800,true),[1,2]);
 rows[0].selected.add('trim');
 rows[1].selected.add('extend');
 assert.deepEqual(ids(1800,true),[2]);
 assert.deepEqual(ids(1800,false),[1,2]);
 assert.deepEqual(ids(2300,false),[]);
 assert.deepEqual(ids(2300,true),[2]);
 assert.deepEqual(ids(2800,true),[]);
 assert.equal(cueEnd(rows[1],true),2800);
});
test('live text and repaired SRT use the same whitespace rules',()=>{
 const plan=repairPlan('00:00:00,000 --> 00:00:01,000\n  Hi  there\n<i>A  B</i>');
 const row=plan.rows[0];
 row.selected.add('space');
 assert.deepEqual(playbackLines(row,false),['  Hi  there','<i>A  B</i>']);
 assert.deepEqual(playbackLines(row,true),['Hi there','<i>A  B</i>']);
 assert.ok(renderRepair(plan).endsWith(playbackLines(row,true).join('\n')));
});
test('playback finds long overlapping cues and unsorted cues among 10,000 rows',()=>{
 const rows=Array.from({length:9999},(_,n)=>({n,start:n*1000,end:n*1000+700}));
 rows.push({n:9999,start:0,end:10000000});
 const index=playbackIndex(rows);
 assert.deepEqual(playingAt(index,9998000,false).map(r=>r.n),[9999,9998]);
 assert.deepEqual(playingAt(index,9998999,false).map(r=>r.n),[9999]);
 assert.deepEqual(playingAt(index,10000000,false),[]);
});
test('one second handles are bounded by video duration',()=>{
 assert.deepEqual(loopRange(10,1200,1800),[0,1800]);
 assert.deepEqual(loopRange(2000,2700,9000),[1000,3700]);
 assert.equal(loopRange(3000,4000,3000),null);
 assert.equal(loopRange(0,5,NaN),null);
});
test('frame stepping uses fractional rates and clamps at both ends',()=>{
 assert.equal(frameTime(.001,'24',-1,1),0);
 assert.equal(frameTime(.99,'25',1,1),1);
 assert.ok(Math.abs(frameTime(0,'29.97',1,1)-1001/30000)<1e-10);
 assert.ok(Math.abs(frameTime(0,'23.976',1,1)-1001/24000)<1e-10);
});
const {qcCompare,qcTokens,glossary,qcReport}=require('../compare.js');
const qcCue=(n,start,end,text)=>({n,start,end,text:[text]});
test('translation pairing resumes after omission and isolates an extra cue',()=>{
 const a=[0,1,2].map(i=>qcCue(i+1,i*1000,i*1000+800,'a'));
 const b=[0,2,3].map(i=>qcCue(i+1,i*1000,i*1000+800,'b'));
 assert.deepEqual(qcCompare(a,b).map(g=>g.flags),[[],['missing'],[],['extra']]);
});
test('splits and merges conserve each cue and tolerate small adjacent overlaps',()=>{
 const a=[qcCue(1,0,3000,'Seoul 12')],b=[qcCue(1,0,1500,'서울'),qcCue(2,1500,3000,'12')];
 for(const [x,y] of [[a,b],[b,a]])assert.deepEqual(qcCompare(x,y).map(g=>g.flags),[['group']]);
 const shifted=b.map(r=>({...r,start:r.start+100,end:r.end+100}));
 assert.deepEqual(qcCompare(b,shifted).map(g=>g.flags),[[],[]]);
 assert.ok(qcCompare(b,shifted,{tolerance:99}).every(g=>g.flags.includes('timing')));
});
test('translation checks normalize common money, date and measurement forms',()=>{
 assert.deepEqual(qcTokens('2026년 5월 1일 5,000원 １２킬로그램'),qcTokens('2026-05-01 ₩5,000 12 kg'));
 assert.deepEqual(qcTokens('١٢'),qcTokens('12'));
 assert.deepEqual(qcTokens('12.50 USD'),qcTokens('$12.5'));
 const groups=qcCompare([qcCue(1,0,3000,'2026-01-02 3kg $10')],[qcCue(1,0,3000,'2026-02-01 3km €11')]);
 for(const k of ['date','money','unit','number'])assert.ok(groups[0].flags.includes(k));
});
test('terminology, speed and length checks never leak text into exports',()=>{
 const groups=qcCompare([qcCue(1,0,1000,'서울')],[qcCue(1,0,1000,'Confidential destination')],{terms:'서울=Seoul',limit:10});
 for(const k of ['length','term','fast'])assert.ok(groups[0].flags.includes(k));
 for(const en of [true,false])for(const only of [true,false])
   assert.doesNotMatch(qcReport(groups,en,only),/서울|Seoul|Confidential/i);
 assert.throws(()=>glossary('bad'));
 assert.throws(()=>glossary('a=b\n'.repeat(51)));
 assert.throws(()=>qcCompare([],[],{limit:0}));
});
test('10,000 bilingual pairs remain aligned with different text',()=>{
 const rows=Array.from({length:10000},(_,i)=>qcCue(i+1,i*1000,i*1000+900,'안녕'));
 const groups=qcCompare(rows,rows.map(r=>({...r,text:['Hello']})));
 assert.equal(groups.length,10000);
 assert.ok(groups.every(g=>!g.flags.length));
});
test('English month names match localized dates and speed unit stays distinct',()=>{
 assert.deepEqual(qcTokens('2026년 12월 31일'),qcTokens('December 31, 2026'));
 assert.deepEqual(qcTokens('31 Dec 2026'),qcTokens('2026年12月31日'));
 assert.notDeepEqual(qcTokens('30 km/h'),qcTokens('30 km'));
});
