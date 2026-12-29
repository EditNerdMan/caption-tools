'use strict';
(function () {
  const check = typeof module === 'object' ? require('./audit.js').inspectCaptions : inspectCaptions;
  function compare(before, after, limit, en) {
    const labels = en
      ? ['Cues','Flagged cues','Overlap','Reading speed','Out of order','Timestamp format','Invalid duration','Empty text']
      : ['전체 구간','확인 필요','겹침','읽기 속도','시작 순서','시간 형식','잘못된 길이','빈 문안'];
    function counts(text) {
      if (/[\0\uFFFD]/.test(text)) throw Error('UTF-8');
      const rows = check(text, limit);
      return [rows.length, rows.filter(r => r.flags.length).length,
        ...['overlap','fast','order','format','duration','empty'].map(key =>
          rows.filter(r => r.flags.includes(key)).length)];
    }
    const a = counts(before), b = counts(after);
    const lines = [en ? 'Before → After · '+limit+' char/s' : '원본 → 수정본 · 초당 '+limit+'자',
      ...labels.map((label,i) => label+'  '+a[i]+' → '+b[i])];
    if (a[0] !== b[0]) lines.push(en ? 'Cue count changed. Review splits and omissions.' : '구간 수 변경. 분할 및 누락을 확인하세요.');
    lines.push(en ? 'Counts only. Review wording and sync manually.' : '건수 비교입니다. 문구와 싱크는 별도로 확인하세요.');
    return lines.join('\n');
  }
  async function read(file) {
    if (!file) throw Error('missing');
    if (file.size>2000000) throw Error('size');
    if (!file.size) throw Error('empty');
    let bytes;
    try { bytes=await file.arrayBuffer(); } catch { throw Error('read'); }
    let text;
    try { text=new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
    catch { throw Error('encoding'); }
    if (!text.trim()) throw Error('empty');
    if (/[\0\uFFFD]/.test(text)) throw Error('encoding');
    return text;
  }
  // The worker numbers change headings; exported text must stay byte-identical.
  function entries(text) {
    return Array.from(text.matchAll(/^\d+\. [^\n]+/gm),m=>({start:m.index,title:m[0]}));
  }
  function entryIndex(value,total) {
    const raw=value.trim();
    if(!/^[0-9]+$/.test(raw))return -1;
    const n=Number(raw);
    return n>=1 && n<=total ? n-1 : -1;
  }
  // Keep elapsed hours (including >24h) and fit only the changed spans.
  function milliseconds(stamp) {
    const [h,m,s,ms]=stamp.split(/[:,]/).map(Number);
    return ((h*60+m)*60+s)*1000+ms;
  }
  function layout(items) {
    let low=Infinity,high=-Infinity;
    const lanes=[[],[],[],[]];
    items.forEach((item,index)=>{
      for(const [side,key] of ['before','after'].entries()) {
        if(!item[key])continue;
        const range=item[key];
        const start=milliseconds(range.start),end=milliseconds(range.end);
        const gaps=range.gaps.map(([a,b])=>[milliseconds(a),milliseconds(b)]);
        low=Math.min(low,start);
        high=Math.max(high,end);
        lanes[2*item.stage+side].push({index,start,end,gaps,type:item.type});
      }
    });
    return {low,high,lanes};
  }
  function hit(bars,x,selected) {
    const hits=bars.filter(b=>x>=b.x-2 && x<=b.right+2);
    if(!hits.length)return -1;
    return hits[(hits.findIndex(b=>b.index===selected)+1)%hits.length].index;
  }
  function parseTime(value) {
    const m=/^(\d{1,2}):([0-5]\d):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(value.trim());
    return m?milliseconds(m[1]+':'+m[2]+':'+m[3]+','+(m[4]||'').padEnd(3,'0')):null;
  }
  function clock(ms) {
    return [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60]
      .map(n=>String(n).padStart(2,'0')).join(':')+'.'+String(ms%1000).padStart(3,'0');
  }
  function viewport(bounds,center,length) {
    const size=Math.min(bounds.high-bounds.low,Math.max(1,Math.round(length)));
    const low=Math.max(bounds.low,Math.min(bounds.high-size,Math.round(center-size/2)));
    return {low,high:low+size};
  }
  function matches(items,type) {
    return items.flatMap((item,i)=>type==='all'||item.type===type?[i]:[]);
  }
  function advance(indices,current,dir,skip=new Set()) {
    const start=indices.indexOf(current),n=indices.length;
    for(let i=1;i<=n;i++) {
      const index=indices[((start<0&&dir<0?0:start)+dir*i+n)%n];
      if(!skip.has(index))return index;
    }
    return -1;
  }
  // Count each report entry once, using its earliest available SRT start.
  function density(starts,indices,bounds,count) {
    const bins=new Uint32Array(count);
    for(const i of indices)bins[Math.min(count-1,Math.floor(count*(starts[i]-bounds.low)/(bounds.high-bounds.low)))]++;
    return bins;
  }
  const decisions=['pending','reviewed','approved','fix','hold'];
  const resolved=status=>status==='approved'||status==='reviewed';
  const reviewLimit=32*1024*1024;
  async function reviewKey(texts,view,items) {
    const bytes=new TextEncoder().encode(JSON.stringify([texts,view,items]));
    const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  }
  function decodeReview(json,key,count) {
    const doc=JSON.parse(json);
    const valid=i=>Number.isInteger(i)&&i>=0&&i<count;
    if(!key||doc?.version!==1||doc.key!==key||!Array.isArray(doc.events)||
      !(doc.current===-1||valid(doc.current)))throw Error('Invalid review');
    const latest=new Map();
    const events=doc.events.map(({index,status,note,at})=>{
      if(!valid(index)||!decisions.includes(status)||typeof note!=='string'||note.length>500||
        !Number.isSafeInteger(at)||at<0||at>8640000000000000)throw Error('Invalid entry');
      const event={index,status,note,at};
      latest.set(index,event);
      return event;
    });
    return {events,latest,current:doc.current};
  }
  // Only comparison metadata and controlled labels cross the team export boundary.
  function handoff(items,latest,labels,onlyOpen,en,view='all') {
    const lines=[];
    items.forEach((item,index)=>{
      const status=latest.get(index)?.status||'pending';
      if(onlyOpen&&resolved(status))return;
      const sides=[item.before,item.after].map(span=>span?span.start+' – '+span.end:'—');
      lines.push('#'+(index+1)+' · '+(en?'Stage '+(item.stage+1):(item.stage+1)+'단계')+
        ' · '+labels[status]+' · '+sides.join(' → '));
    });
    const title=onlyOpen?(en?'Unresolved':'미해결'):(en?'Team report':'전달용 보고서');
    const scope=view==='review'?(en?'Review ranges only':'검토 구간만'):(en?'All changes':'전체 변경');
    const key=en?'Entry · Stage · Status · Before → After (SRT)':'항목 · 단계 · 상태 · 수정 전 → 수정 후 (SRT)';
    return ['Caption Review · '+title+' · '+scope+' · '+lines.length,key,...lines].join('\n')+'\n';
  }
  // Keep the loaded text separate. Only rebuild fields the editor selects.
  function repairPlan(source,requests=[]) {
    if(!source.trim()||source.length>2000000||/[\0\uFFFD]/.test(source)||
       new TextEncoder().encode(source).length>2000000)throw Error('size');
    const lines=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n');
    const rows=[];
    const empty=line=>/^[ \t]*$/.test(line);
    let i=0;
    const stamp='(\\d{1,3}:[0-5]\\d:[0-5]\\d[.,]\\d{1,3})';
    const pattern=new RegExp('^'+stamp+'[ \\t]*-->[ \\t]*'+stamp+'$');
    const normalize=t=>{
      const [whole,part]=t.split(/[.,]/);
      return whole.padStart(8,'0')+','+part.padEnd(3,'0');
    };
    while(i<lines.length && empty(lines[i]))i++;
    const prefix=lines.slice(0,i);
    while(i<lines.length) {
      const n=rows.length+1;
      if(n>10000)throw Error('size');
      const number=/^\d+$/.test(lines[i].trim())?lines[i++]:null;
      const timing=lines[i++]||'';
      const match=pattern.exec(timing.trim());
      if(!match)throw Error(String(n));
      const a=normalize(match[1]),b=normalize(match[2]);
      const start=milliseconds(a),end=milliseconds(b);
      const text=[],separator=[];
      while(i<lines.length&&!empty(lines[i]))text.push(lines[i++]);
      if(end<=start||!text.length||text.some(line=>/-->/.test(line)))throw Error(String(n));
      while(i<lines.length&&empty(lines[i]))separator.push(lines[i++]);
      rows.push({n,number,timing,a,b,start,end,text,separator,changes:[],selected:new Set()});
    }
    if(!rows.length)throw Error('size');
    const ordered=rows.every((r,j)=>!j||r.start>rows[j-1].start);
    const ranges=requests.map(r=>[milliseconds(r.start),milliseconds(r.end)]).sort((a,b)=>a[0]-b[0]);
    let cursor=0,maxEnd=-1;
    for(const r of (ordered?rows:rows.slice().sort((a,b)=>a.start-b.start))){
      while(cursor<ranges.length&&ranges[cursor][0]<=r.start)maxEnd=Math.max(maxEnd,ranges[cursor++][1]);
      r.requested=r.end<=maxEnd;
    }
    for(const [j,r] of rows.entries()){
      const offer=(k,auto=false)=>{r.changes.push(k);if(auto)r.selected.add(k);};
      if(r.number!==String(r.n))offer('number',true);
      if(r.timing!==r.a+' --> '+r.b)offer('format',true);
      const cleaned=r.text.map(line=>line.replace(/[ \t]+/g,' ').trim());
      if(cleaned.some((line,k)=>line!==r.text[k]&&!/[<>{}]/.test(r.text[k]))||
        (j+1<rows.length&&r.separator.length>1))offer('space');
      const next=rows[j+1];
      if(!ordered||!next)continue;
      if(r.end>next.start&&next.start-r.start>=500){
        r.newEnd=next.start;
        offer('trim');
      }else if(r.end-r.start<1000&&r.end<next.start){
        r.newEnd=Math.min(r.start+1000,next.start);
        offer('extend');
      }
    }
    return {prefix,rows,ordered};
  }
  function cueLines(r,original=false) {
    const has=k=>!original&&r.selected.has(k);
    const id=has('number')?String(r.n):r.number;
    const end=has('trim')||has('extend')?clock(r.newEnd).replace('.',','):r.b;
    const timing=has('format')?r.a+' --> '+end:
      end===r.b?r.timing:r.timing.replace(/(-->[ \t]*)[\d:,.]+/,'$1'+end);
    const text=playbackLines(r,!original);
    return [...(id===null?[]:[id]),timing,...text];
  }
  function renderRepair(plan) {
    const lines=plan.prefix.slice();
    for(const r of plan.rows){
      for(const line of cueLines(r))lines.push(line);
      if(r.selected.has('space')&&r.n<plan.rows.length&&r.separator.length>1)lines.push('');
      else for(const line of r.separator)lines.push(line);
    }
    return lines.join('\n');
  }
  function playbackLines(row,edited) {
    if(!edited||!row.selected.has('space'))return row.text;
    return row.text.map(line=>/[<>{}]/.test(line)?line:line.replace(/[ \t]+/g,' ').trim());
  }
  function cueEnd(row,edited) {
    return edited&&(row.selected.has('trim')||row.selected.has('extend'))?row.newEnd:row.end;
  }
  // Prefix maxima allow overlapping cues, including a long cue under many short ones.
  function playbackIndex(rows) {
    let max=0;
    return rows.slice().sort((a,b)=>a.start-b.start||a.n-b.n).map(row=>{
      max=Math.max(max,row.end,row.newEnd||0);
      return {row,max};
    });
  }
  function playingAt(index,t,edited) {
    let lo=0,hi=index.length;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(index[mid].row.start<=t)lo=mid+1;
      else hi=mid;
    }
    const active=[];
    for(let i=lo-1;i>=0&&index[i].max>t;i--){
      const r=index[i].row;
      if(t<cueEnd(r,edited))active.push(r);
    }
    return active.reverse();
  }
  function loopRange(start,end,duration) {
    if(!Number.isFinite(duration)||start>=duration||start<0||end<=start)return null;
    return [Math.max(0,start-1000),Math.min(duration,end+1000)];
  }
  function frameTime(t,fps,dir,duration) {
    const rate=({'23.976':24000/1001,'29.97':30000/1001,'59.94':60000/1001})[fps]||Number(fps);
    return Math.max(0,Math.min(duration,t+dir/rate));
  }
  const qcLabels={
    missing:['Missing translation','번역 누락 후보'],extra:['Extra translation','추가 번역 후보'],
    group:['Split / merge','분할·병합'],conflict:['Overlap / order','겹침·순서'],
    timing:['Timing','시각 차이'],fast:['Reading speed','읽기 속도'],
    length:['Length ratio','길이 차이'],number:['Numbers','숫자'],date:['Dates','날짜'],
    money:['Amounts','금액'],unit:['Measurements','측정값·단위'],term:['Glossary','용어 불일치']
  };
  function qcText(r){
    return r.text.join(' ').replace(/<[^>]*>/g,'').normalize('NFKC').replace(/\s+/g,' ').trim();
  }
  function glossary(text){
    if(text.length>5000)throw Error('terms');
    const pairs=text.split(/\r?\n/).filter(line=>line.trim()).map(line=>{
      const pair=line.split('=').map(s=>s.normalize('NFKC').trim().toLowerCase());
      if(pair.length!==2||pair.some(s=>!s||s.length>100))throw Error('terms');
      return pair;
    });
    if(pairs.length>50)throw Error('terms');
    return pairs;
  }
  function qcTokens(text){
    const values={number:[],date:[],money:[],unit:[]};
    const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
    function englishDate(month,day,year){
      const m=months.indexOf(month.slice(0,3))+1;
      values.date.push(year+'-'+m+'-'+Number(day));
      return ' ';
    }
    const clean=text.normalize('NFKC').toLowerCase()
      .replace(/[٠-٩۰-۹]/g,ch=>String(ch.charCodeAt(0)%16))
      .replace(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b/g,
        (_,m,d,y)=>englishDate(m,d,y))
      .replace(/\b(\d{1,2}) (jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.? (\d{4})\b/g,
        (_,d,m,y)=>englishDate(m,d,y))
      .replace(/(\d{4})\s*(?:[-./]|년|年)\s*(\d{1,2})\s*(?:[-./]|월|月)\s*(\d{1,2})\s*[일日]?/g,
        (_,y,m,d)=>{values.date.push(y+'-'+Number(m)+'-'+Number(d));return ' ';})
      .replace(/(\d),(?=\d{3}(?!\d))/g,'$1').replace(/(\d),(?=\d)/g,'$1.');
    const currency={'$':'usd','€':'eur','₩':'krw','원':'krw','달러':'usd','유로':'eur','¥':'yen/yuan','£':'gbp'};
    const units={'킬로그램':'kg','그램':'g','킬로미터':'km','미터':'m','리터':'l','퍼센트':'%','밀리미터':'mm','센티미터':'cm'};
    for(const m of clean.matchAll(/(usd|krw|eur|gbp|[₩$€¥£])?[ \t]*([+−-]?\d+(?:\.\d+)?)[ \t]*(usd|krw|eur|gbp|원|달러|유로|킬로그램|그램|킬로미터|밀리미터|센티미터|미터|리터|퍼센트|%|(?:kg|mg|km\/h|km|cm|mm|ml|mph|°c|°f|gb|mb|hz|g|m|l)(?![a-z]))?/g)){
      const [integer,fraction='']=m[2].replace('−','-').replace(/^\+/,'').split('.');
      let last=fraction.length;
      while(last&&fraction[last-1]==='0')last--;
      const digits=fraction.slice(0,last);
      const value=integer.replace(/^(-?)0+(?=\d)/,'$1')+(digits?'.'+digits:'');
      values.number.push(value);
      const cur=m[1]||(/^(usd|krw|eur|gbp|원|달러|유로)$/.test(m[3])?m[3]:null);
      if(cur)values.money.push(value+' '+(currency[cur]||cur));
      else if(m[3])values.unit.push(value+' '+(units[m[3]]||m[3]));
    }
    for(const v of Object.values(values))v.sort();
    return values;
  }
  // Sweep by elapsed time. Ignore tiny edge overlaps between adjacent translations.
  function qcGroups(left,right){
    const sorted=rows=>rows.slice().sort((a,b)=>a.start-b.start||a.n-b.n);
    const a=sorted(left),b=sorted(right),groups=[];
    const paired=(x,y)=>Math.min(x.end,y.end)-Math.max(x.start,y.start)>=Math.min(x.end-x.start,y.end-y.start)/2;
    let i=0,j=0;
    while(i<a.length||j<b.length){
      const x=a[i],y=b[j];
      const group={source:[],target:[]};
      if(x&&y&&paired(x,y)){
        group.source.push(a[i++]);group.target.push(b[j++]);
        while(i<a.length||j<b.length){
          if(a[i]&&paired(a[i],b[j-1]))group.source.push(a[i++]);
          else if(b[j]&&paired(a[i-1],b[j]))group.target.push(b[j++]);
          else break;
        }
      }else if(!y||(x&&x.start<=y.start))group.source.push(a[i++]);
      else group.target.push(b[j++]);
      groups.push(group);
    }
    return groups;
  }
  function qcCompare(left,right,{limit=17,tolerance=100,terms=''}={}){
    if(!Number.isInteger(limit)||limit<1||limit>80||!Number.isInteger(tolerance)||tolerance<0||tolerance>5000)throw Error('settings');
    const pairs=glossary(terms);
    const prepare=rows=>{
      const marked=new Set();
      let active;
      for(const [i,r] of rows.entries()){
        if(i&&r.start<rows[i-1].start)marked.add(r);
        if(active&&active.end>r.start){marked.add(active);marked.add(r);}
        if(!active||active.end<=r.end)active=r;
      }
      return marked;
    };
    const conflicts=new Set([...prepare(left),...prepare(right)]);
    return qcGroups(left,right).map(({source,target})=>{
      const flags=[],details=[];
      const all=source.concat(target);
      const start=Math.min(...all.map(r=>r.start)),end=Math.max(...all.map(r=>r.end));
      const a=source.map(qcText).join(' '),b=target.map(qcText).join(' ');
      const cps=Math.max(0,...target.map(r=>Array.from(qcText(r)).length*1000/(r.end-r.start)));
      if(!a)flags.push('extra');
      if(!b)flags.push('missing');
      if(source.length>1||target.length>1)flags.push('group');
      if(all.some(r=>conflicts.has(r)))flags.push('conflict');
      if(cps>limit)flags.push('fast');
      if(a&&b){
        const ds=target[0].start-source[0].start;
        const de=Math.max(...target.map(r=>r.end))-Math.max(...source.map(r=>r.end));
        if(Math.max(Math.abs(ds),Math.abs(de))>tolerance){
          flags.push('timing');
          details.push('Δ '+ds+' / '+de+' ms');
        }
        const na=Array.from(a).length,nb=Array.from(b).length;
        if(Math.max(na,nb)>=12&&(nb>na*3||na>nb*3))flags.push('length');
        const src=qcTokens(a),dst=qcTokens(b);
        for(const k of Object.keys(src)){
          if(src[k].join('|')!==dst[k].join('|')){
            flags.push(k);
            details.push((src[k].join(', ')||'—')+' → '+(dst[k].join(', ')||'—'));
          }
        }
        const lower=a.toLowerCase(),translation=b.toLowerCase();
        for(const [from,to] of pairs)if(lower.includes(from)&&!translation.includes(to)){
          if(!flags.includes('term'))flags.push('term');
          details.push(from+' → '+to);
        }
      }
      return {source,target,start,end,cps,flags,details};
    });
  }
  function qcReport(groups,en,onlyIssues,settings){
    const list=groups.filter(g=>!onlyIssues||g.flags.length);
    const ids=rows=>rows.map(r=>'#'+r.n).join(', ')||'—';
    return ['Caption Translate QC · '+(onlyIssues?(en?'Review requests':'수정 검토 요청'):(en?'Full report':'전체 보고서'))+' · '+list.length,
      ...(settings?[settings.limit+' '+(en?'char/s':'자/초')+' · ±'+settings.tolerance+' ms']:[]),
      en?'SRT time | Source → Translation | Peak target speed | Checks':'SRT 시각 | 원문 → 번역 | 번역 최고 속도 | 확인 항목',
      ...list.map(g=>clock(g.start)+' – '+clock(g.end)+' | '+ids(g.source)+' → '+ids(g.target)+' | '+
        g.cps.toFixed(1)+' '+(en?'char/s':'자/초')+' | '+(g.flags.map(k=>qcLabels[k][en?0:1]).join(', ')||'—'))].join('\n')+'\n';
  }
  if (typeof module === 'object') { module.exports = {compare, read, entries, entryIndex, layout, hit, parseTime, viewport, matches, advance, density, reviewKey, decodeReview, handoff, repairPlan, renderRepair, playbackIndex, playingAt, playbackLines, cueEnd, loopRange, frameTime, qcCompare, qcReport, qcTokens, glossary}; return; }
  const by = id => document.getElementById(id);
  const en = document.documentElement.lang === 'en';
  const msg = (a,b) => en ? a : b;
  const repairEl=id=>by('fix-'+id);
  const repairNames={
    number:msg('Renumber','번호 정렬'),format:msg('Time format','시간 표기'),
    space:msg('Whitespace','공백·빈 줄'),trim:msg('Shorten overlap','겹침 단축'),extend:msg('Extend duration','노출 연장')
  };
  let plan=null;
  const cp=k=>by('cp-'+k);
  const media=cp('video');
  const hasPlayer=typeof media?.play==='function';
  let movie='',animation=0,screen=null,focusSpan=null,looping=false,lastText='',lastTick=-1;
  const qc=id=>by('qc-'+id);
  let translation=null,qcVersion=0,qcPending=null;
  function resetQC(){
    qcVersion++;
    if(screen?.kind==='dual')clearScreen();
    translation=qcPending=null;
    qc('body').hidden=true;
    qc('list').textContent=qc('result').textContent='';
  }
  function dualScreen(group){
    if(!translation)return;
    if(!movie||!Number.isFinite(media.duration)){
      qcPending={group};
      cp('file').focus();
      by('player').scrollIntoView();
      return;
    }
    qcPending=null;
    clearScreen();
    setScreen('dual',translation.index,msg('Source + translation','원문 + 번역'));
    if(group)targetSpan(group.start,group.end);
    if(!cp('pin').checked||getComputedStyle(by('player')).position!=='sticky')by('player').scrollIntoView();
  }
  function qcPage(){
    const {list,page}=translation;
    qc('prev').disabled=!page;
    qc('next').disabled=page+20>=list.length;
    qc('page').textContent=list.length?(page+1)+'–'+Math.min(page+20,list.length)+' / '+list.length:msg('No matches','해당 항목 없음');
    qc('list').textContent='';
    const node=(tag,text='',style='')=>{
      const el=document.createElement(tag);
      el.textContent=text;el.className=style;
      return el;
    };
    for(const group of list.slice(page,page+20)){
      const card=node('article'),header=node('div'),cells=node('div','','qc-grid');
      const seek=node('button','▶ '+clock(group.start));
      seek.type='button';
      seek.onclick=()=>dualScreen(group);
      header.append(seek,node('span',group.flags.length?group.flags.map(k=>qcLabels[k][en?0:1]).join(' · '):msg('No flags','표시 없음'),group.flags.length?'qc-flags':''));
      header.append(node('small',group.cps.toFixed(1)+msg(' char/s','자/초')));
      for(const [i,rows] of [group.source,group.target].entries()){
        const cell=node('div','','qc-cell');
        cell.append(node('strong',i?msg('Translation','번역'):msg('Source','원문')));
        if(!rows.length)cell.append(' —');
        for(const r of rows.slice(0,50)){
          cell.append(node('small','#'+r.n+' · '+clock(r.start)+' – '+clock(r.end)));
          const text=node('span',qcText(r));text.dir='auto';cell.append(text);
        }
        if(rows.length>50)cell.append('… +'+(rows.length-50));
        cells.append(cell);
      }
      card.append(header,cells);
      if(group.details.length)card.append(node('small',group.details.join(' · ').slice(0,500)));
      qc('list').append(card);
    }
  }
  function qcFilter(){
    const k=qc('filter').value;
    translation.page=0;
    translation.list=translation.groups.filter(g=>k==='all'||(k==='issues'?g.flags.length:g.flags.includes(k)));
    qcPage();
  }
  async function runQC(sample){
    resetQC();
    const id=qcVersion;
    const examples=[
      '1\n00:00:00,000 --> 00:00:01,800\n서울까지 12km\n\n2\n00:00:02,000 --> 00:00:03,000\n도착했습니다\n\n3\n00:00:03,500 --> 00:00:05,000\n2026년 5월 1일\n\n4\n00:00:05,200 --> 00:00:06,500\n요금은 5,000원입니다',
      '1\n00:00:00,200 --> 00:00:01,800\n15 km to Seoul\n\n2\n00:00:03,500 --> 00:00:05,000\n2026-05-02\n\n3\n00:00:05,200 --> 00:00:06,500\nFare: ₩5,000\n\n4\n00:00:06,800 --> 00:00:07,900\nWelcome!'
    ];
    if(!sample&&(!qc('a').files.length||!qc('b').files.length)){
      qc('result').textContent=msg('Choose both SRT files.','원문과 번역 SRT를 모두 선택하세요.');return;
    }
    qc('result').textContent=msg('Checking locally…','기기에서 검수 중…');
    let side=0;
    try{
      const inputs=[];
      for(const key of ['a','b']){
        const text=sample?examples[side]:await read(qc(key).files[0]);
        if(id!==qcVersion)return;
        inputs.push(repairPlan(text).rows);
        side++;
      }
      const limit=Number(qc('speed').value),tolerance=qc('tol').value===''?NaN:Number(qc('tol').value);
      const groups=qcCompare(...inputs,{limit,tolerance,terms:qc('terms').value});
      const issues=groups.filter(g=>g.flags.length).length;
      translation={groups,limit,tolerance,index:inputs.map((rows,i)=>playbackIndex(rows.map(r=>({...r,lang:i}))))};
      qc('body').hidden=false;
      qc('result').textContent=(sample?msg('Fictional sample','가상 예시'):msg('Selected files','선택 파일'))+
        ' · '+msg('Source / target ','원문 / 번역 ')+inputs[0].length+' / '+inputs[1].length+
        ' · '+msg('Groups to review ','확인 후보 ')+issues+' / '+groups.length;
      qc('filter').value=issues?'issues':'all';
      qcFilter();
    }catch(e){
      if(id!==qcVersion)return;
      qc('result').textContent=e.message==='terms'?msg('Use up to 50 source=translation pairs, 100 characters per field.','원문=번역 형식으로 각 100자 이하, 최대 50쌍을 입력하세요.'):
        side===2?msg('Enter integer limits of 1–80 char/s and 0–5000 ms.','속도 1~80, 허용치 0~5000ms를 정수로 입력하세요.'):
        (side?msg('Translation','번역'):msg('Source','원문'))+msg(' · Check UTF-8, 2 MB, 10,000 cues and SRT format.',' · UTF-8, 2MB, 1만 구간 및 SRT 형식을 확인하세요.')+
        (/^\d+$/.test(e.message)?' #'+e.message:'');
    }
  }
  if(qc('run')&&qc('filter')?.append){
    for(const [key,labels] of Object.entries(qcLabels)){
      const opt=document.createElement('option');
      opt.value=key;opt.textContent=labels[en?0:1];qc('filter').append(opt);
    }
    for(const key of ['a','b'])qc(key).onchange=resetQC;
    for(const key of ['speed','tol','terms'])qc(key).oninput=()=>{
      if(key==='speed')qc('lang').value='custom';
      resetQC();
    };
    qc('lang').onchange=()=>{
      resetQC();
      if(qc('lang').value!=='custom')qc('speed').value=qc('lang').value;
    };
    qc('run').onclick=()=>runQC(false);
    qc('sample').onclick=()=>runQC(true);
    qc('clear').onclick=()=>{resetQC();for(const k of ['a','b','terms'])qc(k).value='';};
    qc('filter').onchange=qcFilter;
    qc('prev').onclick=()=>{translation.page-=20;qcPage();};
    qc('next').onclick=()=>{translation.page+=20;qcPage();};
    qc('play').onclick=()=>dualScreen(null);
    for(const k of ['full','todo'])qc(k).onclick=()=>{
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([qcReport(translation.groups,en,k==='todo',translation)],{type:'text/plain;charset=utf-8'}));
      link.download='caption-translate-'+k+'.txt';
      document.body.appendChild(link);
      try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),2000);}
    };
  }
  function clearScreen(){
    screen=null;
    focusSpan=null;
    looping=false;
    if(!hasPlayer)return;
    cp('lines').textContent=cp('stats').textContent=cp('mode').textContent=cp('notice').textContent='';
    for(const k of ['before','after','loop','replay']){
      cp(k).disabled=true;
      cp(k).setAttribute('aria-pressed','false');
    }
    cp('input').setAttribute('aria-pressed','false');
    lastText='';
  }
  function updateScreen(force=false){
    if(!movie||!Number.isFinite(media.duration))return;
    const t=Math.floor(media.currentTime*1000+.001);
    if(!force&&lastTick===t)return;
    lastTick=t;
    cp('clock').textContent=clock(t);
    if(!screen)return;
    const dual=screen.kind==='dual';
    const active=dual?screen.index.flatMap(index=>playingAt(index,t,false).slice(0,2)):
      playingAt(screen.index,t,screen.edited);
    const key=active.length+'|'+active.slice(0,4).map(r=>dual?r.lang+'-'+r.n:r.n).join(',');
    if(!force&&lastText===key)return;
    lastText=key;
    const lines=[],stats=[];
    for(const r of active.slice(0,4)){
      const text=playbackLines(r,screen.edited).join('\n').replace(/<[^>]*>/g,'');
      const ms=cueEnd(r,screen.edited)-r.start;
      const speed=Array.from(text.normalize().replace(/\s+/g,' ').trim()).length*1000/ms;
      lines.push(text);
      stats.push((dual?(r.lang?msg('Target ','번역 '):msg('Source ','원문 ')):'')+'#'+r.n+' · '+(ms/1000).toFixed(3)+' s · '+speed.toFixed(1)+msg(' char/s','자/초'));
    }
    if(active.length>4)stats.push('+'+(active.length-4));
    cp('lines').textContent=lines.join('\n');
    cp('stats').textContent=stats.join('\n')||msg('No active cue','표시 중인 자막 없음');
  }
  function setScreen(kind,index,label,edited=false){
    screen={kind,index,edited};
    cp('mode').textContent=label;
    cp('notice').textContent='';
    for(const k of ['before','after']){
      cp(k).disabled=kind==='input'||kind==='revision'||kind==='dual';
      cp(k).setAttribute('aria-pressed',String(!cp(k).disabled&&edited===(k==='after')));
    }
    cp('input').setAttribute('aria-pressed',String(kind==='input'));
    updateScreen(true);
  }
  function inputScreen(){
    clearScreen();
    if(!movie)return;
    const source=by('source').value;
    try {
      const {rows}=repairPlan(source);
      const sample=source===(en?englishSample:exampleSRT);
      setScreen('input',playbackIndex(rows),sample?msg('Sample SRT','가상 예시'):msg('SRT input','입력 자막'));
    }catch{
      cp('notice').textContent=msg('Load a valid SRT above to preview captions.','위에서 정상 SRT를 불러오세요.');
    }
  }
  function repairScreen(edited=true){
    if(!movie||!plan)return;
    if(screen?.kind!=='repair')clearScreen();
    plan.playback??=playbackIndex(plan.rows);
    const name=plan.kind==='sample'?msg('Sample','예시'):msg('Repair','복구');
    setScreen('repair',plan.playback,name+' · '+(edited?msg('After','수정 후'):msg('Before','수정 전')),edited);
  }
  function comparisonScreen(after){
    if(!movie||!session||current<0)return;
    const stage=chart.items[current].stage;
    const offset=stage*2+Number(after);
    const sourceIndex=session.sources.length===2?Number(after):[0,2,2,1][offset];
    try{
      session.playback[sourceIndex]??=playbackIndex(repairPlan(session.sources[sourceIndex]).rows);
      setScreen('diff',session.playback[sourceIndex],chart.names[offset],after);
    }catch{
      clearScreen();
      cp('notice').textContent=msg('Cannot preview this SRT.','해당 SRT를 미리 볼 수 없습니다.');
    }
  }
  function setLoop(value){
    looping=!!value;
    cp('loop').setAttribute('aria-pressed',String(looping));
  }
  function targetSpan(start,end){
    if(!movie)return;
    focusSpan=loopRange(start,end,media.duration*1000);
    cp('loop').disabled=cp('replay').disabled=!focusSpan;
    if(!focusSpan){
      setLoop(false);
      media.pause();
      cp('notice').textContent=msg('Range outside the video.','영상 길이를 벗어난 구간입니다.');
      return;
    }
    cp('notice').textContent='';
    media.currentTime=(looping?focusSpan[0]:start)/1000;
    updateScreen(true);
  }
  function playRange(){
    if(!focusSpan)return;
    media.currentTime=focusSpan[0]/1000;
    const url=movie;
    media.play().catch(()=>{if(movie===url)cp('notice').textContent=msg('Press play to resume.','재생 버튼을 누르세요.');});
  }
  function playbackTick(){
    if(!movie||media.paused)return;
    if(looping&&focusSpan&&!media.seeking&&media.currentTime*1000>=focusSpan[1])media.currentTime=focusSpan[0]/1000;
    updateScreen();
    animation=requestAnimationFrame(playbackTick);
  }
  function releaseMovie(){
    if(!hasPlayer)return;
    cancelAnimationFrame(animation);
    const old=movie;
    movie='';
    media.pause();
    media.removeAttribute('src');
    media.load();
    if(old)URL.revokeObjectURL(old);
    clearScreen();
    cp('board').hidden=true;
    cp('clock').textContent='';
    cp('close').disabled=true;
    cp('pin').checked=false;
    by('player').classList.remove('pinned');
  }
  if(hasPlayer){
    cp('close').disabled=true;
    cp('close').onclick=()=>{releaseMovie();cp('file').value='';};
    cp('pin').onchange=()=>by('player').classList.toggle('pinned',cp('pin').checked);
    cp('file').onchange=()=>{
      const file=cp('file').files[0];
      releaseMovie();
      if(!file)return;
      if(/\.(m3u8?|mpd|pls)$/i.test(file.name)||/mpegurl|dash\+xml/i.test(file.type)){
        cp('file').value='';
        cp('notice').textContent=msg('Choose a local video file, not a playlist.','재생 목록 대신 로컬 영상 파일을 선택하세요.');
        return;
      }
      movie=URL.createObjectURL(file);
      cp('close').disabled=false;
      cp('notice').textContent=msg('Opening video locally…','기기에서 영상 여는 중…');
      media.src=movie;
    };
    media.onerror=()=>{
      if(!movie||!media.error)return;
      cp('close').click();
      cp('notice').textContent=msg('Cannot play this file. Try an H.264 MP4.','재생할 수 없는 파일입니다. H.264 MP4를 사용해 보세요.');
    };
    media.onloadedmetadata=()=>{
      if(!movie||media.currentSrc!==movie)return;
      cp('board').hidden=false;
      cp('notice').textContent='';
      if(qcPending)dualScreen(qcPending.group);
      else if(plan)repairScreen();
      else if(session&&current>=0)comparisonScreen(!!chart.items[current].after);
      else inputScreen();
      updateScreen(true);
    };
    media.onplay=()=>{cancelAnimationFrame(animation);playbackTick();};
    media.onpause=()=>{cancelAnimationFrame(animation);updateScreen(true);};
    media.onended=()=>{if(looping&&focusSpan)playRange();};
    media.onseeked=media.ontimeupdate=()=>updateScreen();
    cp('input').onclick=inputScreen;
    for(const k of ['before','after'])cp(k).onclick=()=>{
      if(screen?.kind==='diff')comparisonScreen(k==='after');
      else repairScreen(k==='after');
    };
    for(const k of ['back','forward'])cp(k).onclick=()=>{
      media.pause();
      setLoop(false);
      media.currentTime=frameTime(media.currentTime,cp('fps').value,k==='back'?-1:1,media.duration);
    };
    cp('loop').onclick=()=>{setLoop(!looping);if(looping)playRange();};
    cp('replay').onclick=playRange;
    window.addEventListener('pagehide',e=>{if(!e.persisted)releaseMovie();});
  }

  function clearRepair() {
    if(screen?.kind==='repair')clearScreen();
    plan=null;
    if(!repairEl('body'))return;
    repairEl('body').hidden=true;
    repairEl('list').textContent=repairEl('message').textContent=repairEl('summary').textContent='';
  }
  function refreshRepair() {
    let selected=0,affected=0;
    for(const r of plan.rows)if(r.selected.size){selected+=r.selected.size;affected++;}
    repairEl('summary').textContent=msg(affected+' / '+plan.rows.length+' cues · '+selected+' edits selected',
      '자막 '+plan.rows.length+'개 중 '+affected+'개 · 수정 '+selected+'건 선택');
    repairEl('srt').disabled=repairEl('log').disabled=!selected;
    repairEl('message').textContent='';
  }
  function repairPage() {
    const list=repairEl('list'),page=plan.page;
    list.textContent='';
    const total=plan.filtered.length;
    repairEl('prev').disabled=!page;
    repairEl('next').disabled=page+20>=total;
    repairEl('page').textContent=total?(page+1)+'–'+Math.min(page+20,total)+' / '+total:msg('Nothing to show','해당 항목 없음');
    for(const r of plan.filtered.slice(page,page+20)) {
      const box=document.createElement('div'),title=document.createElement('strong');
      box.className='fix-row';
      title.textContent='#'+r.n+(r.requested?msg(' · Needs changes',' · 수정 필요'):'');
      box.append(title);
      const watch=document.createElement('button');
      watch.type='button';
      watch.textContent=msg('Preview #','영상 보기 #')+r.n;
      watch.onclick=()=>{
        if(!movie)cp('file').focus();
        else {
          repairScreen();
          targetSpan(r.start,Math.max(r.end,r.newEnd||0));
        }
        if(!cp('pin').checked||getComputedStyle(by('player')).position!=='sticky')by('player').scrollIntoView();
      };
      box.append(watch,document.createElement('br'));
      const pair=document.createElement('div'),before=document.createElement('pre'),after=document.createElement('pre');
      pair.className='fix-pair';
      const preview=()=>{
        const separator=r.n<plan.rows.length&&r.separator.length>1;
        const tail=original=>separator?'\n'+msg('Blank lines ','구분 빈 줄 ')+
          (original||!r.selected.has('space')?r.separator.length:1):'';
        before.textContent=msg('Before','수정 전')+'\n'+cueLines(r,true).join('\n')+tail(true);
        after.textContent=msg('After','수정 후')+'\n'+cueLines(r).join('\n')+tail(false);
      };
      for(const k of r.changes) {
        const label=document.createElement('label'),input=document.createElement('input');
        input.type='checkbox';
        input.checked=r.selected.has(k);
        input.dataset.kind=k;
        input.onchange=()=>{
          if(input.checked)r.selected.add(k);
          else r.selected.delete(k);
          repairScreen();
          preview();
          refreshRepair();
        };
        label.append(input,repairNames[k]);
        box.append(label);
      }
      if(!r.changes.length)box.append(msg('Manual edit needed','직접 편집 필요'));
      preview();
      pair.append(before,after);
      box.append(pair);
      list.append(box);
    }
    refreshRepair();
  }
  function filterRepair() {
    const key=repairEl('filter').value;
    plan.page=0;
    plan.filtered=plan.rows.filter(r=>key==='all'?r.changes.length||r.requested:
      key==='request'?r.requested:r.changes.includes(key));
    repairPage();
  }
  function startRepair(source,kind,requests=[]) {
    clearRepair();
    try {
      plan=repairPlan(source,requests);
    } catch(error) {
      repairEl('message').textContent=/^\d+$/.test(error.message)?
        msg('Check timing, cue boundaries and text at #','시각·자막 구분·문안을 확인하세요. #')+error.message:
        msg('Choose a UTF-8 SRT up to 2 MB and 10,000 cues.','2MB, 1만 구간 이하의 UTF-8 SRT를 선택하세요.');
      return;
    }
    plan.kind=kind;
    const origin=kind==='sample'?msg('Fictional repair sample','가상 복구 예시'):
      kind==='review'?msg('Caption Review · revision / final','Caption Review · 수정본 또는 최종본'):msg('Current SRT input','현재 입력한 SRT');
    repairEl('origin').textContent=origin+(plan.ordered?'':msg(' · Unordered or simultaneous starts. Timing edits disabled.',
      ' · 시작 시각 역전 또는 중복으로 시간 조정 제안을 껐습니다.'))+
      (kind==='review'?msg(' · Requests match final-stage time ranges only. Other stages and deletions require manual checks.',
        ' · 마지막 단계 수정 요청의 수정 후 시간 범위만 연결합니다. 이전 단계와 삭제된 구간은 직접 확인하세요.'):'');
    repairEl('body').hidden=false;
    repairEl('filter').value=requests.length?'request':'all';
    if(kind==='review')for(const r of plan.rows)if(!r.requested)r.selected.clear();
    filterRepair();
    repairScreen();
  }
  function downloadRepair(log) {
    const message=repairEl('message');
    try {
      const text=renderRepair(plan);
      if(new TextEncoder().encode(text).length>2000000)throw Error();
      const speed=Number(by('limit').value);
      const rows=check(text,speed);
      const bad=rows.find(r=>r.start===undefined);
      if(bad||rows.length!==plan.rows.length){
        message.textContent=msg('Select time formatting or check cue #','시간 표기를 선택하거나 해당 자막을 확인하세요. #')+(bad?.n||1);
        return;
      }
      const flags=rows.filter(r=>r.flags.length).length;
      const result=msg('Cues still flagged · ','수정 후 확인 필요 구간 · ')+flags;
      const warnings=rows.filter(r=>r.flags.length).map(r=>'#'+r.n+' '+r.flags.join(', '));
      const lines=['Caption Repair · '+plan.kind,result];
      for(const r of plan.rows)if(r.selected.size) {
        let line='#'+r.n+' · '+r.changes.filter(k=>r.selected.has(k)).map(k=>repairNames[k]).join(' · ');
        if(r.selected.has('trim')||r.selected.has('extend'))line+=' · '+r.b+' → '+clock(r.newEnd).replace('.',',');
        lines.push(line);
      }
      if(warnings.length)lines.push('',msg('Remaining checks','남은 확인 항목'),...warnings);
      const link=document.createElement('a');
      const blob=new Blob([log?lines.join('\n')+'\n':text],{type:log?'text/plain;charset=utf-8':'application/x-subrip;charset=utf-8'});
      link.download=log?'caption-repair-log.txt':'caption-repaired.srt';
      link.href=URL.createObjectURL(blob);
      document.body.appendChild(link);
      try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),2000);}
      message.textContent=result+' · '+msg('Download requested','다운로드 요청');
    }catch{
      message.textContent=msg('Check output size (2 MB) and reading speed (1–80).','출력 크기(2MB)와 초당 글자 수(1~80)를 확인하세요.');
    }
  }
  if(repairEl('run')) {
    repairEl('run').onclick=()=>startRepair(by('source').value,'input');
    repairEl('sample').onclick=()=>startRepair('7\n0:00:01.0 --> 00:00:03.000\n'+msg('First  light','첫  햇살')+
      '\n\n\n9\n00:00:02,800 --> 00:00:03,300\n'+msg('Dawn','새벽')+'\n\n3\n00:00:04,000 --> 00:00:06,000\n'+msg('New day','새로운 하루'),'sample');
    repairEl('filter').onchange=filterRepair;
    repairEl('prev').onclick=()=>{plan.page-=20;repairPage();};
    repairEl('next').onclick=()=>{plan.page+=20;repairPage();};
    for(const id of ['basic','none'])repairEl(id).onclick=()=>{
      for(const r of plan.rows)r.selected=new Set(id==='basic'?r.changes.filter(k=>k==='number'||k==='format'):[]);
      repairPage();
      repairScreen();
    };
    repairEl('srt').onclick=()=>downloadRepair(false);
    repairEl('log').onclick=()=>downloadRepair(true);
    if(repairEl('link'))repairEl('link').onclick=()=>{
      if(!session)return;
      const stage=chart.names.length===4?1:0;
      const requests=chart.items.filter((item,i)=>item.stage===stage&&item.after&&session.latest.get(i)?.status==='fix').map(item=>item.after);
      startRepair(session.revision,'review',requests);
      if(plan&&!requests.length)repairEl('message').textContent=msg(
        'No final-side change requests. Showing general suggestions with no edits selected.',
        '최종 수정본에 연결할 요청이 없습니다. 일반 제안은 선택 해제 상태로 표시합니다.');
      by('repair').scrollIntoView();
    };
  }
  // A slow file must never overwrite a newer edit, result, sample or reset.
  function bindSingleFile() {
    const file=by('file'),source=by('source'),out=by('out'),limit=by('limit');
    let revision=0;
    const runButton=by('run');
    function cancel() {
      clearRepair();
      revision++;
      runButton.disabled=false;
      if(repairEl('run'))repairEl('run').disabled=false;
      file.value='';
      out.textContent='';
    }
    function inspect() {
      const speed=Number(limit.value);
      if(!Number.isInteger(speed) || speed<1 || speed>80) {
        out.textContent=msg('Use a whole number from 1 to 80 for characters per second.',
          '초당 글자 수는 1~80 사이의 정수로 입력하세요.');
        return;
      }
      if(/[\0\uFFFD]/.test(source.value)) {
        out.textContent=msg('Check the UTF-8 encoding.','UTF-8 인코딩을 확인하세요.');
        return;
      }
      try { out.textContent=explain(check(source.value,speed),en); }
      catch { out.textContent=msg('Use 1–10,000 cues and up to 2,000,000 UTF-16 code units.',
        '자막 1~10,000개, UTF-16 코드 단위 2,000,000개 이하로 입력하세요.'); }
    }
    source.oninput=()=>{cancel();if(movie)inputScreen();};
    limit.oninput=()=>{out.textContent='';};
    file.onchange=async ()=>{
      clearRepair();
      if(screen?.kind==='input')clearScreen();
      const id=++revision,selected=file.files[0];
      if(repairEl('run'))repairEl('run').disabled=!!selected;
      runButton.disabled=!!selected;
      if(!selected){out.textContent='';return;}
      out.textContent=msg('Reading locally…','기기에서 읽는 중…');
      let text;
      try { text=await read(selected); }
      catch(error) {
        if(id!==revision)return;
        runButton.disabled=false;
        if(repairEl('run'))repairEl('run').disabled=false;
        file.value='';
        const reason={
          size:msg('Choose a file up to 2 MB.','2MB 이하 파일을 선택하세요.'),
          empty:msg('The file is empty.','빈 파일입니다.'),
          encoding:msg('Export as UTF-8 SRT.','UTF-8 SRT로 다시 내보내세요.')
        };
        out.textContent=(reason[error.message] || msg('Could not read the file.','파일을 읽지 못했습니다.'))+
          msg(' Text unchanged.',' 입력 내용은 유지했습니다.');
        return;
      }
      if(id!==revision)return;
      runButton.disabled=false;
      if(repairEl('run'))repairEl('run').disabled=false;
      source.value=text;
      if(movie)inputScreen();
      inspect();
    };
    by('clear').onclick=()=>{cancel();source.value='';if(movie)clearScreen();};
    by('demo').onclick=()=>{cancel();source.value=en?englishSample:exampleSRT;inspect();if(movie)inputScreen();};
    runButton.onclick=inspect;
    by('demo').onclick();
  }
  if(typeof explain==='function')bindSingleFile();
  const inputs = [by('cmp-a'),by('cmp-b')];
  const result = by('cmp-report'), copy = by('cmp-copy'), status = by('cmp-status');
  const countFix=by('cmp-fix'),limit=by('limit');
  const middle=by('diff-middle'),removeMiddle=by('diff-remove');
  let generation = 0;
  function updateMiddle() {
    if(removeMiddle)removeMiddle.hidden=!middle?.files?.length;
  }
  if(middle) {
    middle.disabled=false;
    middle.onchange=()=>{clear();updateMiddle();};
  }
  if(removeMiddle)removeMiddle.onclick=()=>{
    middle.value='';
    updateMiddle();
    clear();
    middle.focus();
  };
  updateMiddle();
  function clear() {
    generation++;
    clearShare();
    rememberSample(false);
    stopDetails();
    if(countFix)countFix.hidden=true;
    limit.removeAttribute?.('aria-invalid');
    limit.removeAttribute?.('aria-describedby');
    result.hidden = copy.disabled = true;
    result.textContent = status.textContent = '';
  }
  const details=by('diff-report'), note=by('diff-status');
  const navigation=by('diff-nav'),fix=by('diff-fix');
  const actions=by('diff-actions'), feedback=by('diff-feedback');
  let worker=null, activeDemo=null, reportName='';
  const exportSource=by('diff-source'),sampleIssue=by('diff-issue'),pilot=by('diff-pilot');
  const visibleReport=()=>!details.hidden && !!details.textContent;
  const steps=by('diff-steps'),position=by('diff-position');
  let headings=[],current=-1;
  const jump=by('diff-jump'),number=by('diff-number'),range=by('diff-range');
  const panel=by('diff-map'),track=by('map-track'),info=by('map-info');
  let chart=null;
  const left=76,rowHeight=34,top=29;
  const control=id=>by('map-'+id);
  const overview=control('overview'),slider=control('pan'),filter=control('filter');
  const pro=!!overview?.getContext;
  const rv=id=>by('rv-'+id);
  const reviewPanel=by('rv');
  let session=null;
  const choice=rv('status'),memo=rv('note');
  function resetReview() {
    if(plan?.kind==='review')clearRepair();
    if(screen?.kind==='diff'||screen?.kind==='revision')clearScreen();
    session=null;
    if(!reviewPanel)return;
    reviewPanel.hidden=true;
    memo.value=rv('file').value=rv('message').textContent='';
    rv('log').open=false;
    rv('total').textContent=rv('number').textContent='';
    choice.value='pending';
    rv('list').textContent='';
    rv('confirm').hidden=true;
  }
  function historyPage() {
    const {events,page,labels}=session;
    rv('total').textContent=msg('History · ','변경 이력 · ')+events.length;
    rv('newer').disabled=!page;
    rv('older').disabled=page+20>=events.length;
    const list=rv('list');
    list.textContent='';
    const end=events.length-page;
    for(const event of events.slice(Math.max(0,end-20),end).reverse()){
      const li=document.createElement('li');
      const link=document.createElement('button');
      link.type='button';
      link.textContent='#'+(event.index+1)+' · '+labels[event.status];
      link.onclick=()=>move(0,event.index);
      li.append(link,' '+new Date(event.at).toLocaleString(),event.note?'\n'+event.note:'');
      list.append(li);
    }
    list.scrollTop=0;
  }
  function syncReview() {
    if(!session)return;
    const entry=session.latest.get(current);
    choice.disabled=memo.disabled=current<0;
    choice.value=entry?.status||'pending';
    memo.value=entry?.note||'';
    rv('number').textContent=current<0?msg('Select a bar','막대 선택'):'#'+(current+1);
    rv('open').disabled=chart.done.size===chart.items.length;
  }
  function recordStatus(status) {
    if(!session){
      if(resolved(status))chart.done.add(current);
      else chart.done.delete(current);
      return;
    }
    if(current<0)return;
    const prev=session.latest.get(current);
    const note=memo.value;
    if((prev?.status||'pending')===status&&(prev?.note||'')===note)return;
    const entry={index:current,status,note,at:Date.now()};
    if(plan?.kind==='review')clearRepair();
    session.latest.set(current,entry);
    session.events.push(entry);
    if(resolved(status))chart.done.add(current);
    else chart.done.delete(current);
    session.page=0;
    session.pending=null;
    rv('confirm').hidden=true;
    rv('message').textContent=msg('Unsaved changes','저장하지 않은 변경 있음');
    syncReview();
    historyPage();
  }
  function beginReview(texts,view) {
    if(!reviewPanel||!chart||!pro)return;
    const active=session={revision:texts[1],sources:texts,playback:[],events:[],latest:new Map(),page:0,view,
      labels:Object.fromEntries(Array.from(choice.options,o=>[o.value,o.textContent]))};
    reviewPanel.hidden=false;
    rv('save').disabled=rv('load').disabled=true;
    historyPage();
    syncReview();
    reviewKey(texts,view,chart.items).then(key=>{
      if(session!==active)return;
      active.key=key;
      rv('save').disabled=rv('load').disabled=false;
    }).catch(()=>{
      if(session===active)rv('message').textContent=msg('Use HTTPS for save and restore.','저장과 복원에는 HTTPS가 필요합니다.');
    });
  }
  function reviewDownload(name,content,json=false) {
    try{
      const blob=new Blob([content],{type:json?'application/json':'text/plain;charset=utf-8'});
      if(json&&blob.size>reviewLimit){
        rv('message').textContent=msg('Work file exceeds 32 MiB.','작업 파일이 32MiB를 초과했습니다.');
        return;
      }
      const a=document.createElement('a');
      a.href=URL.createObjectURL(blob);
      a.download='caption-review-'+name;
      document.body.appendChild(a);
      try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
      rv('message').textContent=msg('Download requested · ','다운로드 요청 · ')+a.download;
    }catch{rv('message').textContent=msg('Download unavailable','다운로드 실패');}
  }
  function restoreReview(data) {
    if(plan?.kind==='review')clearRepair();
    session.latest=data.latest;
    session.events=data.events;
    session.pending=null;
    session.page=0;
    chart.done.clear();
    for(const [index,event] of data.latest)if(resolved(event.status))chart.done.add(index);
    filter.value='all';
    refreshFilter();
    move(0,data.current<0?undefined:data.current);
    historyPage();
    rv('confirm').hidden=true;
    rv('message').textContent=msg('Restored · ','복원 완료 · ')+data.events.length;
  }
  if(reviewPanel&&pro) {
    choice.onchange=memo.onchange=()=>{recordStatus(choice.value);draw();};
    rv('newer').onclick=()=>{session.page-=20;historyPage();};
    rv('older').onclick=()=>{session.page+=20;historyPage();};
    rv('open').onclick=()=>{
      const next=advance(chart.items.map((_,i)=>i),current,1,chart.done);
      if(next>=0)move(0,next);
    };
    rv('save').onclick=()=>reviewDownload('work.json',JSON.stringify({
      version:1,key:session.key,events:session.events,current
    }),true);
    for(const kind of ['report','todo'])rv(kind).onclick=()=>reviewDownload(kind+'-'+session.view+'.txt',
      handoff(chart.items,session.latest,session.labels,kind==='todo',en,session.view));
    rv('load').onclick=()=>rv('file').click();
    rv('cancel').onclick=()=>{session.pending=null;rv('confirm').hidden=true;};
    rv('replace').onclick=()=>{if(session.pending)restoreReview(session.pending);};
    rv('file').onchange=async()=>{
      const input=rv('file'),file=input.files[0],active=session;
      input.value='';
      if(!file||!active)return;
      const ticket=active.ticket={};
      active.pending=null;
      rv('confirm').hidden=true;
      try{
        if(file.size>reviewLimit)throw Error();
        const bytes=await file.arrayBuffer();
        if(active!==session||ticket!==session.ticket)return;
        const data=decodeReview(new TextDecoder('utf-8',{fatal:true}).decode(bytes),active.key,chart.items.length);
        if(active.events.length){
          active.pending=data;
          rv('confirm').hidden=false;
          rv('message').textContent='';
        }else restoreReview(data);
      }catch{
        if(active===session&&ticket===session.ticket)rv('message').textContent=msg(
          'Cannot restore. Check SRT contents, order, report view and JSON (max 32 MiB).',
          '복원 실패. 자막 내용·순서·보고서 보기와 JSON 파일(최대 32MiB)을 확인하세요.');
      }
    };
  }
  function refreshFilter() {
    chart.indices=matches(chart.items,filter.value);
    chart.visible=new Set(chart.indices);
    chart.bins=density(chart.starts,chart.indices,chart,96);
  }
  function windowAt(center,size=chart.view.high-chart.view.low) {
    chart.view=viewport(chart,center,size);
    draw();
  }
  function overviewBar(width,scale) {
    const {low,high,indices,view,bins,done}=chart;
    const size=view.high-view.low,total=high-low;
    const x=t=>width*(t-low)/total;
    overview.width=Math.round(width*scale);
    overview.height=36*scale;
    const c=overview.getContext('2d');
    c.scale(scale,scale);
    c.fillStyle='#203e48';
    c.fillRect(0,0,width,36);
    const peak=Math.max(1,...bins);
    c.fillStyle='#55e2ce';
    bins.forEach((v,i)=>{
      const h=30*Math.sqrt(v/peak);
      c.fillRect(i*width/bins.length,34-h,width/bins.length-1,h);
    });
    const w=Math.max(2,x(view.high)-x(view.low));
    const start=Math.min(width-w,x(view.low));
    c.fillStyle='#071418ab';
    c.fillRect(0,0,start,36);
    c.fillRect(start+w,0,width-start-w,36);
    c.strokeStyle='white';
    c.strokeRect(start+.5,.5,w-1,35);
    slider.max=String(total-size);
    slider.value=String(view.low-low);
    slider.disabled=size===total;
    slider.setAttribute('aria-valuetext',clock(view.low));
    control('out').disabled=size===total;
    control('in').disabled=size<=100;
    control('window').textContent=clock(view.low)+' – '+clock(view.high);
    const completed=indices.reduce((sum,i)=>sum+Number(done.has(i)),0);
    const progress=control('progress');
    progress.max=indices.length||1;
    progress.value=completed;
    control('done').disabled=!chart.visible.has(current);
    control('auto').disabled=!chart.visible.has(current)||done.has(current);
    control('done').textContent=done.has(current)?msg('Undo review','완료 취소'):msg('Mark reviewed','검토 완료');
    control('pending').disabled=completed===indices.length;
    for(const id of ['prev','next'])control(id).disabled=!indices.length;
    const status=indices.length?msg('Reviewed ','검토 완료 ')+completed+' / '+indices.length+
      ' · '+Math.floor(100*completed/indices.length)+'%':msg('No matching changes','해당 유형의 변경 없음');
    control('state').textContent=status+' · '+msg('Total ','전체 ')+done.size+' / '+chart.items.length;
  }
  function navigate(dir,pending=false) {
    const index=advance(chart.indices,current,dir,pending?chart.done:undefined);
    if(index>=0)move(0,index);
  }
  let drag=null,suppress=false;
  if(pro) {
    filter.onchange=()=>{
      refreshFilter();
      move(0);
      navigate(1);
    };
    control('prev').onclick=()=>navigate(-1);
    control('next').onclick=()=>navigate(1);
    control('pending').onclick=()=>navigate(1,true);
    control('auto').onclick=()=>{
      if(!chart.visible.has(current))return;
      recordStatus('reviewed');
      const next=advance(chart.indices,current,1,chart.done);
      if(next>=0)move(0,next);
      else draw();
    };
    control('done').onclick=()=>{
      if(!chart.visible.has(current))return;
      recordStatus(chart.done.has(current)?'pending':'reviewed');
      draw();
    };
    control('fit').onclick=()=>{chart.cursor=null;windowAt(chart.low,chart.high-chart.low);};
    for(const [id,factor] of [['in',.5],['out',2]])control(id).onclick=()=>{
      const {low,high}=chart.view;
      const anchor=chart.cursor??chart.starts[current];
      windowAt(anchor>=low&&anchor<high?anchor:(low+high)/2,Math.max(100,(high-low)*factor));
    };
    slider.oninput=()=>{
      const size=chart.view.high-chart.view.low;
      windowAt(chart.low+Number(slider.value)+size/2);
    };
    const time=control('time');
    control('seek').onclick=()=>{
      const t=parseTime(time.value);
      if(t===null||t<chart.low||t>chart.high) {
        control('state').textContent=msg('Enter a time between ','입력 가능 시각 ')+clock(chart.low)+' – '+clock(chart.high);
        time.focus();
        return;
      }
      chart.cursor=t;
      if(movie){
        setLoop(false);
        if(t<media.duration*1000){
          cp('notice').textContent='';
          if(session&&chart&&current<0){
            try{
              session.playback[1]??=playbackIndex(repairPlan(session.revision).rows);
              setScreen('revision',session.playback[1],chart.names.at(-1));
            }catch{clearScreen();}
          }
          media.currentTime=t/1000;
        }else cp('notice').textContent=msg('Range outside the video.','영상 길이를 벗어난 구간입니다.');
      }
      windowAt(t,Math.min(10000,chart.view.high-chart.view.low));
    };
    time.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();control('seek').click();}};
    for(const surface of [track,overview]) {
      const pan=e=>{
        if(!drag||drag.id!==e.pointerId||!chart)return;
        const delta=e.clientX-drag.start;
        if(surface===track && !suppress && Math.abs(delta)<5)return;
        const rect=surface.getBoundingClientRect();
        if(surface===overview) {
          const total=chart.high-chart.low;
          windowAt(chart.low+(e.clientX-rect.left)*total/rect.width,
            drag.size===total?Math.max(100,total/4):drag.size);
        }
        else if(rect.width>left+4) {
          suppress=true;
          windowAt(drag.center-delta*drag.size/(rect.width-left-4));
        }
      };
      surface.onpointerdown=e=>{
        if(!chart||e.button!==0||!e.isPrimary)return;
        suppress=false;
        const {low,high}=chart.view;
        drag={id:e.pointerId,start:e.clientX,center:(low+high)/2,size:high-low};
        surface.setPointerCapture(e.pointerId);
        pan(e);
      };
      surface.onpointermove=pan;
      surface.onpointerup=surface.onpointercancel=surface.onlostpointercapture=()=>{drag=null;};
    }
  }
  function draw() {
    if(!chart || panel.hidden)return;
    const {lanes,names,items}=chart;
    const {low,high}=chart.view;
    const width=track.clientWidth,height=top+names.length*rowHeight+4;
    if(width<=left+8)return;
    const scale=Math.min(window.devicePixelRatio||1,3);
    if(pro)overviewBar(width,scale);
    chart.painted=[];
    track.style.height=height+'px';
    track.width=Math.round(width*scale);
    track.height=Math.round(height*scale);
    const ctx=track.getContext('2d');
    ctx.scale(scale,scale);
    const span=width-left-4;
    const x=time=>left+span*(time-low)/(high-low);
    ctx.font='12px system-ui, sans-serif';
    ctx.textBaseline='middle';
    const ticks=Math.min(high-low,span>450?4:span>245?2:1);
    for(let i=0;i<=ticks;i++) {
      const t=Math.round(low+(high-low)*i/ticks);
      const stamp=[Math.floor(t/3600000),Math.floor(t/60000)%60,Math.floor(t/1000)%60]
        .map(n=>String(n).padStart(2,'0')).join(':');
      ctx.textAlign=i===0?'left':i===ticks?'right':'center';
      ctx.fillStyle='#c0d8df';
      const label=(high<3600000?stamp.slice(3):stamp)+(high-low<10000?'.'+String(t%1000).padStart(3,'0'):'');
      ctx.fillText(label,x(t),11,span/ticks*(ticks===1 ? .45 : .64));
    }
    ctx.textAlign='left';
    names.forEach((name,i)=>{
      const y=top+i*rowHeight;
      ctx.fillStyle='#d5e6eb';
      ctx.fillText(name,0,y+14,left-6);
      ctx.fillStyle='#203e48';
      ctx.fillRect(left,y,span,28);
      ctx.fillStyle='#37535c';
      for(let k=1;k<ticks*4;k++)ctx.fillRect(left+span*k/(ticks*4),y,1,28);
      let active;
      chart.painted[i]=[];
      for(const b of lanes[i]) {
        if(b.end<=low||b.start>=high||(pro&&!chart.visible.has(b.index)))continue;
        chart.painted[i].push(b);
        b.x=Math.max(left,Math.min(x(b.start),left+span-3));
        b.right=Math.min(left+span,Math.max(b.x+3,x(b.end)));
        ctx.fillStyle=b.type==='review'?'#ffd363':b.type==='timing'?'#55e2ce':
          ['added','removed'].includes(b.type)?'#ff987e':'#b4a0ff';
        ctx.fillRect(b.x,y+4,b.right-b.x-1,20);
        ctx.fillStyle='#10252c';
        for(const [a,z] of b.gaps)if(z>low&&a<high)
          ctx.fillRect(Math.max(left,x(a)),y+4,Math.max(1,x(Math.min(high,z))-x(Math.max(low,a))),20);
        if(chart.done.has(b.index)) {
          ctx.fillStyle='white';
          ctx.fillRect(b.x,y+25,b.right-b.x-1,2);
        }
        if(b.index===current)active=b;
      }
      if(active) {
        ctx.strokeStyle='white';
        ctx.lineWidth=2;
        ctx.strokeRect(active.x-1,y+2,active.right-active.x+1,24);
      }
    });
    if(chart.cursor!=null&&chart.cursor>=low&&chart.cursor<=high){
      ctx.fillStyle='#ff637d';
      ctx.fillRect(x(chart.cursor)-1,top,2,height-top);
    }
    const item=items[current];
    info.textContent=item?[headings[current].title,...['before','after'].flatMap((key,i)=>
      item[key]?[names[2*item.stage+i]+' '+item[key].start+' → '+item[key].end,
        ...item[key].gaps.map(g=>msg('Gap ','공백 ')+g[2]+' ms')]:[])].join(' · '):'';
  }
  function showMap(items,staged) {
    if(!track?.getContext || !items?.length || items.length!==headings.length)return;
    const names=staged?msg(['1 Original','1 Interim','2 Interim','2 Final'],
      ['1 원본','1 중간본','2 중간본','2 최종본']):msg(['Original','Revision'],['원본','수정본']);
    chart={...layout(items),items,names,done:new Set(),cursor:null};
    chart.view={low:chart.low,high:chart.high};
    if(pro) {
      chart.starts=items.map(item=>Math.min(...[item.before,item.after].filter(Boolean).map(r=>milliseconds(r.start))));
      filter.value='all';
      control('time').value='';
      control('tools').hidden=control('review').hidden=false;
      refreshFilter();
    }
    by('map-count').textContent=msg('Entries · '+items.length, '항목 '+items.length+'건');
    panel.hidden=false;
    draw();
  }
  if(track?.getContext) {
    if(typeof ResizeObserver==='function') {
      let lastWidth=0;
      new ResizeObserver(()=>{
        if(track.clientWidth!==lastWidth){lastWidth=track.clientWidth;draw();}
      }).observe(track);
    } else window.addEventListener('resize',draw);
    track.onclick=event=>{
      if(!chart||suppress)return;
      const rect=track.getBoundingClientRect();
      const lane=Math.floor((event.clientY-rect.top-top)/rowHeight);
      const index=hit(chart.painted[lane]||[],event.clientX-rect.left,current);
      if(index>=0)move(0,index,true,lane%2===1);
    };
  }
  function setEntry(value) {
    if(!number)return;
    number.value=value;
    number.removeAttribute?.('aria-invalid');
  }
  function move(step,target,keepView=false,after) {
    if (!visibleReport() || !headings.length) return;
    const text=details.textContent;
    if (!step && target===undefined) {
      setEntry('');
      current=-1;
      if(screen?.kind==='diff'||screen?.kind==='revision')clearScreen();
      syncReview();
      draw();
      details.textContent=text;
      details.scrollTop=0;
      position.textContent=msg('Report summary','보고서 요약');
      return;
    }
    const n=headings.length;
    current=target ?? (current<0?(step>0?0:n-1):(current+step+n)%n);
    if(chart&&pro) {
      if(movie&&session){
        const item=chart.items[current];
        const side=after??!!item.after;
        const range=side?item.after:item.before;
        if(range){
          comparisonScreen(side);
          targetSpan(milliseconds(range.start),milliseconds(range.end));
        }
      }
      if(!chart.visible.has(current)){filter.value='all';refreshFilter();}
      chart.cursor=null;
      const t=chart.starts[current],{low,high}=chart.view;
      if(!keepView&&(t<low||t>=high))chart.view=viewport(chart,t,high-low);
    }
    draw();
    syncReview();
    setEntry(String(current+1));
    const {start,title}=headings[current];
    const mark=document.createElement('mark');
    mark.textContent=title;
    details.replaceChildren(text.slice(0,start),mark,text.slice(start+title.length));
    details.scrollTop+=mark.getBoundingClientRect().top-details.getBoundingClientRect().top-12;
    position.textContent=msg('Entry ','항목 ')+(current+1)+' / '+n+' · '+title.slice(title.indexOf(' ')+1);
  }
  if(jump) {
    const go=()=>{
      if(jump.hidden || !visibleReport())return;
      const target=entryIndex(number.value,headings.length);
      if(target<0) {
        number.setAttribute('aria-invalid','true');
        position.textContent=msg('Enter a whole number from 1 to '+headings.length+'.',
          '1부터 '+headings.length+'까지의 정수를 입력하세요.');
        number.focus();
        number.select();
        return;
      }
      move(0,target);
    };
    by('diff-go').onclick=go;
    number.onkeydown=event=>{
      if(event.key==='Enter' && !event.isComposing) {
        event.preventDefault();
        go();
      }
    };
  }
  if(steps) {
    by('diff-prev').onclick=()=>move(-1);
    by('diff-next').onclick=()=>move(1);
    by('diff-top').onclick=()=>move(0);
  }
  if(actions) {
    by('diff-copy').onclick=async()=>{
      if(!visibleReport())return;
      const id=generation;
      try {
        await navigator.clipboard.writeText(details.textContent);
        if(id===generation)feedback.textContent=msg('Report copied.','보고서를 복사했습니다.');
      } catch {
        if(id===generation)feedback.textContent=msg('Select the text to copy it or save a TXT file.',
          '보고서를 직접 선택해 복사하거나 TXT로 저장하세요.');
      }
    };
    by('diff-save').onclick=()=>{
      if(!visibleReport())return;
      let url;
      try {
        const file=new Blob([details.textContent],{type:'text/plain;charset=utf-8'});
        url=URL.createObjectURL(file);
        const link=document.createElement('a');
        link.href=url;
        link.download=reportName;
        document.body.appendChild(link);
        try { link.click(); } finally { link.remove(); }
        feedback.textContent=msg('TXT download requested.','TXT 다운로드를 요청했습니다.');
      } catch {
        feedback.textContent=msg('Could not start the download. Copy the report instead.',
          '다운로드를 시작할 수 없습니다. 보고서 복사를 이용하세요.');
      } finally {
        if(url)setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
    };
  }
  function stopDetails() {
    if(worker) worker.terminate();
    worker=null;
    activeDemo=null;
    reportName='';
    if(exportSource)exportSource.textContent='';
    if(sampleIssue)sampleIssue.hidden=true;
    if(pilot)pilot.hidden=true;
    current=-1;
    headings=[];
    resetReview();
    chart=null;
    drag=null;
    suppress=false;
    if(pro){overview.width=0;control('time').value='';}
    if(panel)panel.hidden=true;
    if(info)info.textContent='';
    if(track?.getContext)track.width=0;
    if(jump){jump.hidden=true;setEntry('');range.textContent='';}
    if(steps){steps.hidden=true;position.textContent='';}
    if(actions){actions.hidden=true;feedback.textContent='';}
    if(navigation)navigation.hidden=true;
    if(fix)fix.hidden=true;
    middle?.removeAttribute?.('aria-invalid');
    middle?.setAttribute?.('aria-describedby','diff-middle-help');
    for(const input of inputs) {
      input.removeAttribute?.('aria-invalid');
      input.setAttribute?.('aria-describedby','cmp-help');
    }
    details.hidden=true;
    details.textContent=note.textContent='';
  }
  // Fictional fixtures from EditNerdMan/premiere-caption-check/examples.
  const samples={
    gap:{label:msg("Gap and merge","공백과 병합"),
      hint:msg("Look for a 120 ms gap between cues 1 and 2 and a merge later on.","1번과 2번 사이에 120ms 공백이 있습니다. 뒤쪽 두 자막은 하나로 합쳐집니다."),
      pair:["1\n00:00:00,000 --> 00:00:02,000\nOpen the gate\n\n2\n00:00:02,000 --> 00:00:03,000\nReady\n\n3\n00:00:03,000 --> 00:00:04,000\n출발할\n\n4\n00:00:04,000 --> 00:00:05,000\n시간입니다\n", "1\n00:00:00,000 --> 00:00:01,000\nOpen\n\n2\n00:00:01,120 --> 00:00:02,000\nthe gate\n\n3\n00:00:02,000 --> 00:00:03,000\nReady\n\n4\n00:00:03,000 --> 00:00:05,000\n출발할 시간입니다\n"]},
    split:{label:msg("Split and merge","분할과 병합"),
      hint:msg("Cue 1 splits in two and cues 3\u20134 merge. No ranges need review.","원본 1번은 둘로 나뉘고 3~4번은 합쳐집니다. 검토 구간은 없습니다."),
      pair:["1\n00:00:00,000 --> 00:00:02,000\nOpen the gate\n\n2\n00:00:02,000 --> 00:00:03,000\nReady\n\n3\n00:00:03,000 --> 00:00:04,000\n출발할\n\n4\n00:00:04,000 --> 00:00:05,000\n시간입니다\n", "1\n00:00:00,000 --> 00:00:01,000\nOpen\n\n2\n00:00:01,000 --> 00:00:02,000\nthe gate\n\n3\n00:00:02,000 --> 00:00:03,000\nReady\n\n4\n00:00:03,000 --> 00:00:05,000\n출발할 시간입니다\n"]},
    resegment:{label:msg("Redistributed words","문장 재분할"),
      hint:msg("One word moves to the next cue without changing the sentence. No ranges need review.","문구는 그대로이고 단어 하나가 다음 자막으로 이동합니다. 검토 구간은 없습니다."),
      pair:["1\n00:00:00,000 --> 00:00:02,000\nOpen the\n\n2\n00:00:02,000 --> 00:00:04,000\ngate now\n", "1\n00:00:00,000 --> 00:00:02,000\nOpen\n\n2\n00:00:02,000 --> 00:00:04,000\nthe gate now\n"]},
    duplicate:{label:msg("Identical copies","같은 시각의 중복"),
      hint:msg("Check which copy remains when cues 2 and 3 have identical timing and wording.","같은 시각에 반복된 2번과 3번 중 어느 자막이 남았는지 확인하세요."),
      pair:["1\n00:00:00,000 --> 00:00:02,000\nOpen the gate\n\n2\n00:00:02,000 --> 00:00:03,000\nReady\n\n3\n00:00:02,000 --> 00:00:03,000\nReady\n\n4\n00:00:03,000 --> 00:00:04,000\n출발할\n\n5\n00:00:04,000 --> 00:00:05,000\n시간입니다\n", "1\n00:00:00,000 --> 00:00:02,000\nOpen the gate\n\n2\n00:00:02,000 --> 00:00:03,000\nReady\n\n3\n00:00:03,000 --> 00:00:04,000\n출발할\n\n4\n00:00:04,000 --> 00:00:05,000\n시간입니다\n"]},
    shift:{label:msg("Export shift and trim","전체 이동과 길이 변경"),
      hint:msg("After a 30-second export shift, cue 4 starts 100 ms late and ends 200 ms early.","전체가 30초 이동했습니다. 4번은 예상보다 100ms 늦게 시작하고 200ms 일찍 끝납니다."),
      pair:["1\n00:00:00,000 --> 00:00:01,000\nFirst bell\n\n2\n00:00:02,000 --> 00:00:03,000\nYes\n\n3\n00:00:04,000 --> 00:00:05,000\nAll aboard\n\n4\n00:00:06,000 --> 00:00:07,000\nPlatform two\n\n5\n00:00:10,000 --> 00:00:11,000\nYes\n\n6\n00:00:12,000 --> 00:00:13,000\nDoors closing\n", "1\n00:00:30,000 --> 00:00:31,000\nFirst bell\n\n2\n00:00:32,000 --> 00:00:33,000\nYes\n\n3\n00:00:34,000 --> 00:00:35,000\nAll aboard\n\n4\n00:00:36,100 --> 00:00:36,500\nPlatform\n\n5\n00:00:36,500 --> 00:00:36,800\ntwo\n\n6\n00:00:40,000 --> 00:00:41,000\nYes\n\n7\n00:00:42,000 --> 00:00:43,000\nDoors closing\n"]},
  };
  samples.stages={
    label:msg('Three versions','세 버전 비교'),
    hint:msg('Stage 1 introduces a 120 ms gap. Stage 2 closes it by moving cue 2 earlier.',
      '1단계에서 120ms 공백이 생기고 2단계에서 2번 자막의 시작을 앞당겨 공백을 없앱니다.'),
    // Order matches the two main file inputs followed by the optional intermediate.
    pair:[samples.gap.pair[0],samples.split.pair[1],samples.gap.pair[1]]
  };
  const picker=by('diff-sample'),hint=by('diff-hint');
  const share=by('diff-share'),shareStatus=by('diff-share-status');
  const key=()=>picker && Object.hasOwn(samples,picker.value)?picker.value:'gap';
  const selectedSample=()=>samples[key()];
  let shareId=0;
  function clearShare() {
    shareId++;
    if(shareStatus)shareStatus.textContent='';
  }
  function rememberSample(active) {
    if(!picker?.dataset)return;
    if(active)picker.dataset.scenario=key();
    else delete picker.dataset.scenario;
  }
  if(share)share.onclick=async()=>{
    const id=++shareId;
    // Only ever copy a public scenario. Never reuse the current page URL.
    const link='https://editnerdman.github.io/caption-tools/'+
      (en?'check-en.html':'check.html')+'?sample='+key()+'#diff';
    try {
      await navigator.clipboard.writeText(link);
      if(id===shareId)shareStatus.textContent=msg('Sample link copied. No files included.',
        '가상 예제 링크를 복사했습니다. 선택 파일은 포함되지 않습니다.');
    } catch {
      if(id===shareId)shareStatus.textContent=link;
    }
  };
  if(picker)picker.onchange=()=>{
    clearShare();
    rememberSample(activeDemo!==false);
    hint.textContent=selectedSample().hint;
    if(activeDemo===true)return analyze(true);
  };
  function inputError(index,code,cue,counts=false) {
    stopDetails();
    const input=index===2?middle:inputs[index];
    const side=index===2?msg('Intermediate','중간본'):index===0?msg('Original','원본'):
      !counts && middle?.files?.length?msg('Final','최종본'):msg('Revision','수정본');
    const reasons={
      missing:msg('Choose a file.','파일을 선택하세요.'),
      size:msg('Choose a file up to 2 MB.','2MB 이하 파일을 선택하세요.'),
      empty:msg('Empty file. Export the captions again.','빈 파일입니다. 자막을 다시 내보내세요.'),
      encoding:msg('Export as UTF-8 SRT.','UTF-8 SRT로 다시 내보내세요.'),
      count:msg('Use up to 10,000 cues per file.','파일당 자막 1만 개 이하로 나누세요.'),
      format:msg('Check the timestamp line in the UTF-8 SRT.','UTF-8 SRT의 시간 표기를 확인하세요.'),
      duration:msg('The end must follow the start.','종료 시각이 시작보다 늦어야 합니다.')
    };
    const output=counts?status:note,link=counts?countFix:fix;
    output.textContent=side+(cue?' #'+cue:'')+' · '+(reasons[code]||
      msg('Could not read this file. Reselect it.','파일을 읽지 못했습니다. 다시 선택하세요.'));
    input.setAttribute?.('aria-invalid','true');
    input.setAttribute?.('aria-describedby',index===2?'diff-middle-help diff-status':counts?'cmp-help cmp-status':'cmp-help diff-status');
    if(link){
      link.href=index===2?'#diff-middle':index===0?'#cmp-a':'#cmp-b';
      link.textContent=msg('Choose file · ', '파일 선택 · ')+side;
      link.hidden=false;
    }
  }
  async function analyze(demo) {
    clear();
    const id=generation;
    rememberSample(demo);
    const files=inputs.map(input=>input.files[0]);
    if(!demo && middle?.files?.[0])files.push(middle.files[0]);
    const missing=files.findIndex(f=>!f);
    if(!demo && missing!==-1)return inputError(missing,'missing');
    activeDemo=demo;
    const fail=()=>{
      if(id!==generation)return;
      stopDetails();
      note.textContent=msg('The comparison tool could not run. Reload the page or try the counts above.',
        '분석 도구를 실행하지 못했습니다. 새로고침하거나 위의 집계 비교를 이용하세요.');
    };
    note.textContent=msg('Comparing on this device…','이 기기에서 비교하는 중…');
    const scenario=demo?key():null;
    const view=by('diff-summary')?.checked?'summary':by('diff-only').checked?'review':'all';
    const texts=demo?samples[scenario].pair:[];
    if(!demo)for(let index=0;index<files.length;index++) {
      try { texts.push(await read(files[index])); }
      catch(error) { if(id===generation)inputError(index,error.message);return; }
      if(id!==generation)return;
    }
    try {
      const [before,after,intermediate]=texts;
      const staged=intermediate!==undefined;
      const job=worker=new Worker('caption-diff-worker.js');
      job.onerror=job.onmessageerror=()=>{if(job===worker)fail();};
      job.onmessage=({data})=>{
        if(id!==generation || job!==worker)return;
        if(!data?.ok){
          // Only inspect failed requests again. Never display source or exceptions.
          if(!demo)for(const [index,text] of texts.entries()) {
            try {
              const bad=check(text,12).find(row=>row.start===undefined);
              if(bad)return inputError(index,bad.flags[0],bad.n);
            } catch(error) {
              if(error.message==='1–10,000')return inputError(index,'count');
            }
          }
          return fail();
        }
        // Fail closed if an older cached worker ignored the intermediate file.
        if(staged && data.stages?.length!==2)return fail();
        stopDetails();
        activeDemo=demo;
        details.textContent=data.text;
        if(steps) {
          headings=entries(data.text);
          showMap(data.timeline,staged);
          beginReview(texts,view);
          steps.hidden=headings.length<2;
          if(jump && headings.length>2){
            jump.hidden=false;
            range.textContent='1–'+headings.length;
          }
          if(!steps.hidden)position.textContent=msg('Entries ','항목 ')+headings.length;
        }
        details.scrollTop=0;
        details.hidden=false;
        if(navigation)navigation.hidden=false;
        if(actions)actions.hidden=false;
        // The public test covers two fictional samples through Jan 5 KST.
        const invite=pilot && demo && (scenario==='gap'||scenario==='shift') &&
          Date.now()<Date.parse('2027-01-06T00:00:00+09:00');
        if(pilot)pilot.hidden=!invite;
        if(sampleIssue)sampleIssue.hidden=!demo || !!invite;
        const count=data.counts?.review;
        const source=demo?msg('Fictional sample','가상 예시')+' · '+samples[scenario].label:
          staged?msg('Three files · two stages','파일 3개 · 단계별 비교'):msg('Selected files','선택 파일');
        const scope=view==='summary'?msg('Summary only','요약만'):
          view==='review'?msg('Review only','검토 대상만'):msg('All changes','전체 변경');
        if(exportSource)exportSource.textContent=source+' · '+scope;
        const tag=demo?(scenario==='gap'?'sample':'sample-'+scenario):staged?'stages':'files';
        reportName=['caption-diff',en?'en':'ko',tag,view].join('-')+'.txt';
        const summary=staged?data.stages.map((c,i)=>msg('Stage '+(i+1)+' review ranges: '+c.review,
          (i+1)+'단계 검토 구간 '+c.review+'건')).join(' · '):msg(count===1?'1 range needs review':count+' ranges need review','검토 구간 '+count+'건');
        note.textContent=[msg('Analysis complete','분석 완료'),source,scope,summary].join(' · ');
      };
      job.postMessage({before,after,timeline:true,...(staged?{intermediate}:{}),language:en?'en':'ko',view});
    } catch { fail(); }
  }
  by('diff-run').onclick=()=>analyze(false);
  by('diff-example').onclick=()=>analyze(true);
  if(picker && typeof location!=='undefined') {
    const keys=new URLSearchParams(location.search).getAll('sample');
    if(keys.length===1 && Object.hasOwn(samples,keys[0])) {
      picker.value=keys[0];
      hint.textContent=selectedSample().hint;
      analyze(true);
    }
  }
  const views=['diff-all','diff-only','diff-summary'].map(by).filter(Boolean);
  for(const input of views)input.onchange=()=>{
    if(input.checked && activeDemo!==null)return analyze(activeDemo);
  };
  function show(a,b) {
    result.textContent = compare(a,b,Number(by('limit').value),en);
    result.hidden = copy.disabled = false;
    status.textContent = '';
  }
  function error() {
    clear();
    status.textContent = msg('Check both UTF-8 SRTs (up to 2 MB each), and use a whole number from 1 to 80.',
      '각 파일은 UTF-8 SRT, 2MB 이하입니다. 초당 글자 수는 1~80 정수로 입력하세요.');
  }
  function validLimit() {
    const value=Number(limit.value);
    if(Number.isInteger(value) && value>=1 && value<=80)return true;
    status.textContent=msg('Use a whole number from 1 to 80 for characters per second.',
      '초당 글자 수는 1~80 사이의 정수로 입력하세요.');
    limit.setAttribute?.('aria-invalid','true');
    limit.setAttribute?.('aria-describedby','cmp-status');
    if(countFix){
      countFix.href='#limit';
      countFix.textContent=msg('Edit reading speed','초당 글자 수 수정');
      countFix.hidden=false;
    }
    return false;
  }
  for (const input of inputs) input.onchange = clear;
  by('limit').addEventListener('input',clear);
  by('cmp-run').onclick = async () => {
    clear();
    const id = generation;
    const files = inputs.map(input => input.files[0]);
    if(!validLimit())return;
    const missing=files.findIndex(file=>!file);
    if(missing!==-1)return inputError(missing,'missing',null,true);
    status.textContent = msg('Reading locally…','기기에서 읽는 중…');
    const texts=[];
    for(const [index,file] of files.entries()) {
      try { texts.push(await read(file)); }
      catch(e) { if(id===generation)inputError(index,e.message,null,true);return; }
      if(id!==generation)return;
    }
    try { show(...texts); }
    catch {
      // Identify the failed side only on error. Invalid timestamps are counted normally.
      for(const [index,text] of texts.entries()) {
        try { check(text,Number(limit.value)); }
        catch(e) {
          if(e.message==='1–10,000')return inputError(index,'count',null,true);
        }
      }
      error();
    }
  };
  by('cmp-reset').onclick = () => {
    clear();
    for(const input of views)input.checked=input===by('diff-all');
    if(picker){picker.value='gap';hint.textContent=samples.gap.hint;}
    for (const input of inputs) input.value = '';
    if(middle){middle.value='';updateMiddle();}
  };
  by('cmp-example').onclick = () => {
    clear();
    if(!validLimit())return;
    by('cmp-reset').onclick();
    const sample = en ? englishSample : exampleSRT;
    try {
      show(sample, sample.replace('02,800','03,000').replace('03,300','04,000'));
      status.textContent = msg('Fictional example · no files selected','가상 예시 · 선택 파일 없음');
    } catch { error(); }
  };
  copy.onclick = async () => {
    if (copy.disabled) return;
    const id = generation;
    try {
      await navigator.clipboard.writeText(result.textContent);
      if (id === generation) status.textContent = msg('Summary copied.','요약을 복사했습니다.');
    } catch {
      if (id === generation) status.textContent = msg('Select and copy the report manually.','결과를 선택해 직접 복사하세요.');
    }
  };
})();
