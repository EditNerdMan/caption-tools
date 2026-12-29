const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('caption-diff-worker.js','utf8');
test('worker matches the verified Caption Diff build',()=>{
 assert.equal(require('node:crypto').createHash('sha256').update(source).digest('hex'),
   '958ba53ad9058cc6d42372697f28deb47d6223175f44c45176416f6647fd1549');
});
for (const lang of ['ko','en']) test(lang+' detailed report, review filter, reset and stale messages',async()=>{
 const html=fs.readFileSync(lang==='en'?'check-en.html':'check.html','utf8');
 const els={},jobs=[];
 for(const [,id] of html.matchAll(/ id="([^"]+)"/g))
   els[id]={files:[],addEventListener(){}};
 class Worker {
   constructor(url) {assert.equal(url,'caption-diff-worker.js');jobs.push(this);}
   postMessage(data) {
     const self={postMessage:msg=>this.reply=()=>this.onmessage({data:msg})};
     vm.runInNewContext(source,{self,TextEncoder});
     self.onmessage({data});
   }
   terminate(){this.stopped=true;}
 }
 vm.runInNewContext(fs.readFileSync('compare.js','utf8'),{Worker,TextDecoder,inspectCaptions:require('../audit.js').inspectCaptions,
   document:{documentElement:{lang},getElementById:id=>els[id]}});
 const report=els['diff-report'],toggle=els['diff-only'];
 await els['diff-example'].onclick();
 jobs[0].reply();
 assert.equal(jobs[0].stopped,true);
 assert.equal(els['diff-nav'].hidden,false);
 assert.equal(els['diff-steps'].hidden,false);
 assert.match(els['diff-status'].textContent,lang==='ko'?/분석 완료.*검토 구간 1건/:/Analysis complete.*1 range needs review/);
 report.scrollTop=150;
 assert.match(report.textContent,/120 ms/);
 assert.match(report.textContent,/2\. (Merge|병합)/);
 assert.doesNotMatch(report.textContent,/Ready|Open the gate/);
 toggle.checked=true;await toggle.onchange();jobs[1].reply();
 assert.equal(report.scrollTop,0);
 assert.equal(els['diff-steps'].hidden,true);
 assert.match(els['diff-status'].textContent,lang==='ko'?/검토 대상만/:/Review only/);
 assert.doesNotMatch(report.textContent,/2\. (Merge|병합)/);
 assert.match(report.textContent,lang==='ko'?/검토 대상만/:/Review only/);
 const cue='00:00:00,000 --> 00:00:02,000\nPrivate';
 for(const id of ['cmp-a','cmp-b']) els[id].files=[new Blob([cue])];
 await els['diff-run'].onclick();
 els['cmp-reset'].onclick();jobs[2].reply();
 assert.equal(jobs[2].stopped,true);
 assert.equal(els['diff-nav'].hidden,true);
 assert.equal(els['diff-position'].textContent,'');
 assert.equal(report.hidden,true);
 assert.equal(report.textContent,'');
 assert.equal(toggle.checked,false);
 assert.equal(els['diff-all'].checked,true);
 assert.equal(els['diff-summary'].checked,false);
 els['cmp-a'].files=[new Blob(['bad'])];
 await els['diff-run'].onclick();jobs[3].reply();
 assert.equal(report.hidden,true);
 assert.match(els['diff-status'].textContent,/UTF-8/);
});

test('export uses visible text only, revokes URLs and ignores late copy feedback',async()=>{
 const els={},urls=[],files=[],jobs=[];
 const html=fs.readFileSync('check-en.html','utf8');
 for(const [,id] of html.matchAll(/ id="([^"]+)"/g))
   els[id]={files:[],addEventListener(){}};
 let copied,resolveCopy;
 const document={documentElement:{lang:'en'},getElementById:id=>els[id],
   body:{appendChild(){}},createElement:()=>({click(){files.push(this.download)},remove(){}})};
 class Worker {
   constructor(){jobs.push(this)}
   postMessage(){this.onmessage({data:{ok:true,text:'Only visible details',counts:{review:1}}})}
   terminate(){}
 }
 const api={Worker,Blob,document,inspectCaptions:require('../audit.js').inspectCaptions,
   navigator:{clipboard:{writeText:s=>{copied=s;return new Promise(r=>{resolveCopy=r})}}},
   URL:{createObjectURL:b=>{urls.push(b);return 'blob:sample'},revokeObjectURL:u=>urls.push(u)},
   setTimeout:fn=>fn()};
 vm.runInNewContext(fs.readFileSync('compare.js','utf8'),api);
 const save=els['diff-save'],copy=els['diff-copy'],feedback=els['diff-feedback'];
 els['diff-only'].checked=true;
 await els['diff-example'].onclick();
 assert.equal(els['diff-actions'].hidden,false);
 save.onclick();
 assert.deepEqual(files,['caption-diff-en-sample-review.txt']);
 assert.equal(await urls[0].text(),'Only visible details');
 assert.equal(urls[1],'blob:sample');
 const pending=copy.onclick();
 assert.equal(copied,'Only visible details');
 els['cmp-reset'].onclick();
 resolveCopy();await pending;
 assert.equal(feedback.textContent,'');
 assert.equal(els['diff-actions'].hidden,true);
 save.onclick();assert.equal(files.length,1);
 await els['diff-example'].onclick();
 api.navigator.clipboard=null;await copy.onclick();
 assert.match(feedback.textContent,/save a TXT/);
});

for(const lang of ['ko','en'])test(lang+' reports the failed side, recovers and distinguishes worker failures',async()=>{
 const html=fs.readFileSync(lang==='en'?'check-en.html':'check.html','utf8'),els={};
 for(const [,id] of html.matchAll(/ id="([^"]+)"/g))
   els[id]={files:[],addEventListener(){},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]}};
 let unavailable=false;
 class Worker {
   constructor(){if(unavailable)throw Error('Private worker path')}
   postMessage(data){
     const self={postMessage:msg=>this.onmessage({data:msg})};
     vm.runInNewContext(source,{self,TextEncoder});
     self.onmessage({data});
   }
   terminate(){}
 }
 vm.runInNewContext(fs.readFileSync('compare.js','utf8'),{Worker,TextDecoder,
   inspectCaptions:require('../audit.js').inspectCaptions,
   document:{documentElement:{lang},getElementById:id=>els[id]}});
 const run=els['diff-run'].onclick,status=els['diff-status'],fix=els['diff-fix'];
 const cue='00:00:00,000 --> 00:00:02,000\nPrivate',good=new Blob([cue]);
 await run();assert.equal(fix.href,'#cmp-a');
 els['cmp-a'].files=[good];
 for(const [file,expected] of [
   [undefined,/Choose a file|파일을 선택/],
   [new Blob(['  ']),/Empty|빈 파일/],
   [{size:2000001},/2 ?MB/],
   [{size:5,arrayBuffer(){throw Error('Private path')}},/Could not read|읽지 못/],
   [new Blob([Uint8Array.of(255)]),/UTF-8/],
   [new Blob([cue+'\n\nbad']),/#2 .*UTF-8/],
   [new Blob([cue.replace('02,000','00,000')]),/#1 .*end|#1 .*종료/],
   [new Blob([(cue+'\n\n').repeat(10001)]),/10,000|1만/]
 ]) {
   els['cmp-b'].files=[file];
   await run();
   assert.match(status.textContent,expected);
   assert.doesNotMatch(status.textContent,/Private/);
   assert.equal(fix.href,'#cmp-b');
   assert.equal(els['cmp-b']['aria-invalid'],'true');
   assert.equal(els['diff-actions'].hidden,true);
 }
 els['cmp-b'].files=[good];unavailable=true;await run();
 assert.match(status.textContent,/Reload|새로고침/);
 assert.equal(fix.hidden,true);
 assert.equal(els['cmp-b']['aria-invalid'],undefined);
 unavailable=false;await run();
 assert.equal(els['diff-report'].hidden,false);
 assert.equal(els['cmp-a'].files[0],good);
});

test('entry navigation indexes numbered headings only, including long reports',()=>{
 const {entries}=require('../compare.js');
 const text='Caption Diff\n#2 / #3 · Overlap\n\n1. 문구\n원본 #1\n\n2. Timing\n00:00:01,000';
 assert.deepEqual(entries(text).map(x=>x.title),['1. 문구','2. Timing']);
 const large=Array.from({length:10000},(_,i)=>(i+1)+'. Timing\nOriginal #'+(i+1)).join('\n\n');
 const last=entries(large).at(-1);
 assert.equal(large.slice(last.start),'10000. Timing\nOriginal #10000');
 assert.deepEqual(entries('No changes'),[]);
});

test('report numbers use one-based positions in the current filtered result',()=>{
 const {entryIndex}=require('../compare.js');
 assert.equal(entryIndex('1',3),0);
 assert.equal(entryIndex(' 002 ',3),1);
 assert.equal(entryIndex('20000',20000),19999);
 for(const raw of ['','0','-1','1.5','2e1','+2','3a','11','1 0','9'.repeat(500)])
   assert.equal(entryIndex(raw,10),-1);
 assert.equal(entryIndex('1',0),-1);
});

for (const lang of ['ko','en']) test(lang+' home and checker link to local Caption Diff',()=>{
 const en=lang==='en',checker=en?'check-en.html':'check.html';
 const home=fs.readFileSync(en?'en.html':'index.html','utf8');
 const page=fs.readFileSync(checker,'utf8');
 assert.ok(home.includes('href="'+checker+'#diff"'));
 assert.ok(home.includes('href="'+checker+'"'));
 assert.ok(page.includes('href="#diff"'));
 assert.ok(page.includes('href="#compare"'));
 assert.equal(page.match(/id="diff"/g).length,1);
 assert.ok(fs.readFileSync('README.md','utf8').includes('/'+checker+'#diff)'));
});

for(const lang of ['ko','en'])test(lang+' scenarios preserve selected files and the active filter',async()=>{
 const html=fs.readFileSync(lang==='en'?'check-en.html':'check.html','utf8'),els={};
 for(const [,id] of html.matchAll(/ id="([^"]+)"/g))
   els[id]={files:[],addEventListener(){}};
 class Worker {
   postMessage(data){
     const self={postMessage:msg=>this.onmessage({data:msg})};
     vm.runInNewContext(source,{self,TextEncoder});
     self.onmessage({data});
   }
   terminate(){}
 }
 let now=Date.parse('2027-01-05T23:59:59+09:00');
 vm.runInNewContext(fs.readFileSync('compare.js','utf8'),{Worker,TextDecoder,
   Date:{parse:Date.parse,now:()=>now},
   inspectCaptions:require('../audit.js').inspectCaptions,
   document:{documentElement:{lang},getElementById:id=>els[id]}});
 const picker=els['diff-sample'],report=els['diff-report'];
 const file=new Blob(['00:00:00,000 --> 00:00:01,000\nPrivate']);
 els['cmp-a'].files=els['cmp-b'].files=[file];
 await els['diff-example'].onclick();
 for(const [key,re] of [['split',/Split 1 · Merge 1|분할 1 · 병합 1/],
   ['resegment',/Resegmented 1|재분할 1/],['duplicate',/#2, #3/],
   ['stages',/3\. (Stage 2|2단계)/],['shift',/\+100 ms \/ -200 ms/],['gap',/120 ms/]]) {
   assert.ok(html.includes('value="'+key+'"'));
   picker.value=key;await picker.onchange();
   assert.match(report.textContent,re);
   const invite=key==='gap'||key==='shift';
   assert.equal(els['diff-issue'].hidden,invite);
   assert.equal(els['diff-pilot'].hidden,!invite);
   assert.match(els['diff-source'].textContent,/Fictional sample|가상 예시/);
   assert.doesNotMatch(report.textContent,/Private|Ready|Platform|gate now|출발할/);
   assert.equal(els['cmp-a'].files[0],file);
 }
 const summary=els['diff-summary'];
 summary.checked=true;await summary.onchange();
 assert.match(els['diff-source'].textContent,/Summary only|요약만/);
 assert.match(report.textContent,/Internal gap 1|중간 공백 1/);
 assert.doesNotMatch(report.textContent,/#|120 ms|00:00|Private/);
 assert.equal(els['diff-steps'].hidden,true);
 summary.checked=false;
 els['diff-only'].checked=true;await els['diff-only'].onchange();
 picker.value='split';await picker.onchange();
 assert.match(report.textContent,/No ranges flagged|검토 대상 없음/);
 await els['diff-run'].onclick();
 const previous=report.textContent;
 picker.value='shift';await picker.onchange();
 assert.equal(report.textContent,previous);
 assert.equal(els['diff-issue'].hidden,true);
 assert.equal(els['diff-pilot'].hidden,true);
 assert.match(els['diff-source'].textContent,/Selected files · Review only|선택 파일 · 검토 대상만/);
 els['cmp-reset'].onclick();
 assert.equal(els['diff-source'].textContent,'');
 assert.equal(els['diff-issue'].hidden,true);
 assert.equal(els['diff-pilot'].hidden,true);
 assert.equal(picker.value,'gap');
 assert.match(els['diff-hint'].textContent,/120/);
 now+=1000;
 await els['diff-example'].onclick();
 assert.equal(els['diff-pilot'].hidden,true);
 assert.equal(els['diff-issue'].hidden,false);
});

for (const lang of ['en','ko']) test(lang+' public sample links allow only one known scenario',async()=>{
 const page=lang==='en'?'check-en.html':'check.html';
 const html=fs.readFileSync(page,'utf8');
 const canonical='https://editnerdman.github.io/caption-tools/'+page+'?sample=shift#diff';
 function init(search,writeText){
   const els={};
   for(const [,id] of html.matchAll(/ id="([^"]+)"/g))
     els[id]={files:[],dataset:{},addEventListener(){}};
   class Worker {
     postMessage(data){
       const self={postMessage:msg=>this.onmessage({data:msg})};
       vm.runInNewContext(source,{self,TextEncoder});
       self.onmessage({data});
     }
     terminate(){}
   }
   vm.runInNewContext(fs.readFileSync('compare.js','utf8'),{Worker,TextDecoder,URLSearchParams,
     location:{search},navigator:{clipboard:{writeText}},inspectCaptions:require('../audit.js').inspectCaptions,
     document:{documentElement:{lang},getElementById:id=>els[id]}});
   return els;
 }
 let copied;
 const els=init('?sample=shift&extra=Private',text=>copied=text);
 assert.match(els['diff-report'].textContent,/\+100 ms \/ -200 ms/);
 assert.equal(els['diff-sample'].dataset.scenario,'shift');
 els['cmp-a'].files=[{name:'Private.srt'}];
 await els['diff-share'].onclick();assert.equal(copied,canonical);
 els['cmp-reset'].onclick();
 assert.equal(els['diff-share-status'].textContent,'');
 assert.equal(els['diff-sample'].dataset.scenario,undefined);
 const fallback=init('?sample=shift',()=>{throw Error('Private')});
 await fallback['diff-share'].onclick();
 assert.equal(fallback['diff-share-status'].textContent,canonical);
 for(const bad of ['?sample=constructor','?sample=shift&sample=gap','?sample=__proto__','?sample=Private']){
   const invalid=init(bad,text=>copied=text);
   assert.equal(invalid['diff-report'].textContent,undefined);
   await invalid['diff-share'].onclick();
   assert.equal(copied,canonical.replace('shift','gap'));
 }
});

test('sample feedback opens a fixed public form without referring URLs or report data',()=>{
 for(const file of ['check.html','check-en.html']){
   const html=fs.readFileSync(file,'utf8');
   const block=html.match(/<p id="diff-issue" hidden>([\s\S]*?)<\/p>/)[1];
   const link=block.match(/<a [^>]+>/)[0];
   assert.equal(link.match(/href="([^"]+)"/)[1],'https://github.com/EditNerdMan/premiere-caption-check/issues/new?template=caption-diff.md');
   assert.match(link,/referrerpolicy="no-referrer"/);
   assert.match(link,/rel="noopener noreferrer"/);
   assert.match(link,/aria-describedby="diff-privacy"/);
   assert.match(block,/<small id="diff-privacy">/);
   assert.match(block,/public GitHub issue|GitHub 공개 이슈/);
 }
});

test('large cuts with zero flagged ranges still prompt an audio spot check',()=>{
 const cues=n=>Array.from({length:n},(_,i)=>{
   const stamp=k=>new Date(1000*k).toISOString().slice(11,23).replace('.',',');
   return stamp(i)+' --> '+stamp(i+1)+'\nFictional '+i;
 }).join('\n\n');
 let result;
 const self={postMessage:r=>result=r};
 vm.runInNewContext(source,{self,TextEncoder});
 for(const language of ['en','ko'])for(const view of ['all','review','summary']){
   self.onmessage({data:{language,view,before:cues(100),after:cues(40)}});
   assert.equal(result.counts.removed,60);
   assert.equal(result.counts.review,0);
   assert.match(result.text,language==='en'?/Large edit possible/:/대규모 편집 가능성/);
   assert.doesNotMatch(result.text,/Fictional/);
 }
});

test('both pilot links go directly to issue 2 without sample or referrer data',()=>{
 for(const file of ['check.html','check-en.html']){
   const html=fs.readFileSync(file,'utf8');
   const block=html.match(/<p id="diff-pilot" hidden>([\s\S]*?)<\/p>/)[1];
   assert.equal(block.match(/href="([^"]+)"/)[1],'https://github.com/EditNerdMan/premiere-caption-check/issues/2');
   assert.match(block,/referrerpolicy="no-referrer"/);
   assert.match(block,/rel="noopener noreferrer"/);
   assert.match(block,/aria-describedby="diff-pilot-privacy"/);
   assert.match(block,/<small id="diff-pilot-privacy">/);
   assert.match(block,/personal details|개인정보/);
 }
});
for(const lang of ['en','ko']) test(lang+' intermediate files invalidate stale results and keep stage labels',async()=>{
 const html=fs.readFileSync(lang==='en'?'check-en.html':'check.html','utf8'),els={},jobs=[];
 for(const [,id] of html.matchAll(/ id="([^"]+)"/g))
   els[id]={files:[],addEventListener(){},focus(){this.focused=true}};
 class Worker {
   constructor(){jobs.push(this)}
   postMessage(data){
     const self={postMessage:msg=>this.reply=()=>this.onmessage({data:msg})};
     vm.runInNewContext(source,{self,TextEncoder});
     self.onmessage({data});
   }
   terminate(){}
 }
 vm.runInNewContext(fs.readFileSync('compare.js','utf8'),{Worker,TextDecoder,
   inspectCaptions:require('../audit.js').inspectCaptions,
   document:{documentElement:{lang},getElementById:id=>els[id]}});
 const middle=els['diff-middle'],report=els['diff-report'],run=els['diff-run'].onclick;
 const good=new Blob(['00:00:00,000 --> 00:00:01,000\nPrivate']);
 els['cmp-a'].files=els['cmp-b'].files=middle.files=[good];
 middle.onchange();await run();
 middle.files=[new Blob(['Private'])];middle.onchange();jobs[0].reply();
 assert.equal(report.hidden,true);
 await run();jobs[1].reply();
 assert.equal(els['diff-fix'].href,'#diff-middle');
 assert.match(els['diff-status'].textContent,/Intermediate|중간본/);
 middle.files=[good];middle.onchange();await run();
 jobs[2].onmessage({data:{ok:true,counts:{review:0},text:'Stale'}});
 assert.equal(report.hidden,true);
 await run();jobs[3].reply();
 assert.match(report.textContent,/Intermediate → Final|중간본 → 최종본/);
 assert.match(els['diff-source'].textContent,/Three files|파일 3개/);
 assert.doesNotMatch(report.textContent,/Private/);
 els['diff-remove'].onclick();
 assert.equal(middle.value,'');
 assert.equal(middle.focused,true);
 assert.equal(report.hidden,true);
 assert.equal(els['cmp-a'].files[0],good);
});
