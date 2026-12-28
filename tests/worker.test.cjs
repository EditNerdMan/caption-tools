const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('caption-diff-worker.js','utf8');
test('worker matches the verified Caption Diff build',()=>{
 assert.equal(require('node:crypto').createHash('sha256').update(source).digest('hex'),
   'dfcb87fc37537a4c11c3274a5e5853986a1abb8bc5c368821c6e5ecee0a6e431');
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
 assert.match(report.textContent,/120 ms/);
 assert.match(report.textContent,/2\. (Merge|병합)/);
 assert.doesNotMatch(report.textContent,/Ready|Open the gate/);
 toggle.checked=true;await toggle.onchange();jobs[1].reply();
 assert.doesNotMatch(report.textContent,/2\. (Merge|병합)/);
 assert.match(report.textContent,lang==='ko'?/검토 대상만/:/Review only/);
 const cue='00:00:00,000 --> 00:00:02,000\nPrivate';
 for(const id of ['cmp-a','cmp-b']) els[id].files=[new Blob([cue])];
 await els['diff-run'].onclick();
 els['cmp-reset'].onclick();jobs[2].reply();
 assert.equal(jobs[2].stopped,true);
 assert.equal(report.hidden,true);
 assert.equal(report.textContent,'');
 assert.equal(toggle.checked,false);
 els['cmp-a'].files=[new Blob(['bad'])];
 await els['diff-run'].onclick();jobs[3].reply();
 assert.equal(report.hidden,true);
 assert.match(els['diff-status'].textContent,/UTF-8/);
});
