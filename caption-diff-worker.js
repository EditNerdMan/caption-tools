// © 2026 EditNerdMan. All rights reserved.
// Generated from EditNerdMan/premiere-caption-check with scripts/build-worker.cjs.
'use strict';
(()=>{
const audit=(()=>{
const module={exports:{}};
'use strict';
function inspectCaptions(source,limit){
 if(!Number.isInteger(limit)||limit<1||limit>80)throw Error('1–80');
 if(source.length>2000000)throw Error('2 MB');
 const blocks=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim().split(/\n[ \t]*\n+/);
 if(!source.trim()||blocks.length>10000)throw Error('1–10,000');
 const rows=blocks.map((b,i)=>{
  const lines=b.trim().split('\n');if(/^\d+$/.test(lines[0].trim()))lines.shift();
  const line=lines.shift()||'',m=line.trim().match(/^(\d{2,3}):([0-5]\d):([0-5]\d)[,.](\d{3})\s*-->\s*(\d{2,3}):([0-5]\d):([0-5]\d)[,.](\d{3})$/);
  const r={n:i+1,flags:[]};if(!m){r.flags.push('format');return r}
  const time=k=>((Number(m[k])*60+Number(m[k+1]))*60+Number(m[k+2]))*1000+Number(m[k+3]);
  const start=time(1),end=time(5);
  if(end<=start){r.flags.push('duration');return r}
  const text=lines.join(' ').normalize().replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
  const speed=Array.from(text).length*1000/(end-start);
  if(!text)r.flags.push('empty');else if(speed>limit)r.flags.push('fast');
  return {...r,start,end,speed:Math.round(speed*10)/10};
 });
 const valid=rows.filter(r=>r.start!==undefined);
 valid.forEach((r,i)=>{if(i&&valid[i-1].start>r.start)r.flags.push('order')});
 let active=null;
 for(const r of valid.sort((a,b)=>a.start-b.start||a.n-b.n)){
  if(active&&r.start<active.end){if(!active.flags.includes('overlap'))active.flags.push('overlap');r.flags.push('overlap')}
  if(!active||r.end>active.end)active=r;
 }
 return rows;
}
const exampleSRT='1\n00:00:01,000 --> 00:00:03,000\n산 너머 첫빛이 번진다\n\n2\n00:00:02,800 --> 00:00:03,300\n어느새 아침이 밝았다\n\n3\n00:00:04,000 --> 00:00:06,000\n새로운 하루';
function explain(rows,en){
 const labels=en?{format:'Timestamp format',duration:'End before or at start',empty:'Empty',fast:'Reading speed',order:'Out of order',overlap:'Overlap'}:{format:'시간 형식',duration:'종료점 오류',empty:'빈 문안',fast:'읽기 속도',order:'순서',overlap:'겹침'};
 const flagged=rows.filter(r=>r.flags.length);
 return [en?flagged.length+' of '+rows.length+' cues flagged':rows.length+'개 중 '+flagged.length+'개 확인 필요',...flagged.slice(0,100).map(r=>'#'+r.n+'    '+r.flags.map(k=>labels[k]).join(' · ')+(r.speed===undefined?'':'    '+r.speed+' '+(en?'char/s':'자/초'))),flagged.length>100?(en?'First 100 shown':'앞 100건만 표시'):''].join('\n');
}
if(typeof module!=='undefined')module.exports={inspectCaptions,exampleSRT,explain};

return module.exports;
})();
const baseline=(()=>{
const module={exports:{}};
'use strict';
const {inspectCaptions} = audit;

// Cue numbers in reports are one-based file positions. SRT IDs may be renumbered.
function parse(source) {
  if (/[\u0000\uFFFD]/.test(source)) throw Error('Invalid UTF-8');
  const rows = inspectCaptions(source, 12);
  const blocks = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n[ \t]*\n+/);
  return rows.map((r,i) => {
    if (r.start === undefined) throw Error('Invalid timing at cue '+(i+1));
    const lines = blocks[i].trim().split('\n');
    const text = lines.slice(/^\d+$/.test(lines[0].trim()) ? 2 : 1).join('\n').normalize('NFC');
    return {n:i+1, start:r.start, end:r.end, text};
  });
}

// Unique unchanged lines in increasing order divide long programs into small edit windows.
function anchors(a,b) {
  function index(rows) {
    const m = new Map();
    rows.forEach((r,i) => {if (r.text) m.set(r.text, m.has(r.text) ? -1 : i);});
    return m;
  }
  const left=index(a), right=index(b), tails=[];
  a.forEach((r,i) => {
    const j=right.get(r.text);
    if (left.get(r.text)!==i || !(j>=0)) return;
    let lo=0, hi=tails.length;
    while (lo<hi) {
      const mid=(lo+hi)>>1;
      if (tails[mid].j<j) lo=mid+1;
      else hi=mid;
    }
    tails[lo]={i,j,prev:tails[lo-1]};
  });
  const chain=[];
  for(let p=tails[tails.length-1];p;p=p.prev) chain.push([p.i,p.j]);
  return chain.reverse();
}

function diff(before,after) {
  const a=parse(before), b=parse(after), changes=[];
  const counts={unchanged:0,added:0,removed:0,text:0,timing:0,both:0,review:0};
  function emit(type,x,y) {
    counts[type]++;
    if(type==='unchanged') return;
    const item={type,before:x?x.n:null,after:y?y.n:null};
    if(x && y) {
      item.startMs=y.start-x.start;
      item.endMs=y.end-x.end;
    }
    changes.push(item);
  }
  function pair(x,y) {
    const moved=x.start!==y.start || x.end!==y.end;
    emit(x.text===y.text ? (moved?'timing':'unchanged') : (moved?'both':'text'),x,y);
  }
  function gap(x,y) {
    const m=x.length,n=y.length;
    if(!m || !n) {
      x.forEach(v=>emit('removed',v,null));
      y.forEach(v=>emit('added',null,v));
      return;
    }
    if(m===n && x.every((u,k)=>u.start===y[k].start && u.end===y[k].end && u.text===y[k].text)) {
      counts.unchanged+=m;
      return;
    }
    // Never allocate a full 10k x 10k table or guess alignment across a rewrite.
    if(m*n>250000) {
      counts.review++;
      changes.push({type:'review',before:x[0].n,beforeEnd:x[m-1].n,after:y[0].n,afterEnd:y[n-1].n});
      return;
    }
    const width=n+1, costs=new Uint32Array((m+1)*width), step=new Uint8Array(costs.length);
    for(let i=1;i<=m;i++) costs[i*width]=i*100;
    for(let j=1;j<=n;j++) costs[j]=j*100;
    for(let i=1;i<=m;i++) for(let j=1;j<=n;j++) {
      const u=x[i-1],v=y[j-1],k=i*width+j;
      const delta=Math.abs(u.start-v.start)+Math.abs(u.end-v.end);
      const overlap=u.start<v.end && v.start<u.end;
      const penalty=u.text===v.text ? Math.min(90,Math.ceil(delta/20))
        : overlap ? 110+Math.min(75,Math.ceil(delta/40)) : 210;
      const match=costs[k-width-1]+penalty,del=costs[k-width]+100,add=costs[k-1]+100;
      costs[k]=Math.min(match,del,add);
      step[k]=costs[k]===match?1:costs[k]===del?2:3;
    }
    const ops=[];
    let i=m,j=n;
    while(i||j) {
      const action=!i?3:!j?2:step[i*width+j];
      if(action===1) ops.push([x[--i],y[--j]]);
      else if(action===2) ops.push([x[--i],null]);
      else ops.push([null,y[--j]]);
    }
    for(const [u,v] of ops.reverse()) {
      if(u&&v) pair(u,v);
      else emit(u?'removed':'added',u,v);
    }
  }
  let i=0,j=0;
  for(const [p,q] of [...anchors(a,b),[a.length,b.length]]) {
    gap(a.slice(i,p),b.slice(j,q));
    if(p<a.length) pair(a[p],b[q]);
    i=p+1;j=q+1;
  }
  return {before:a.length,after:b.length,counts,changes};
}
module.exports={diff};

return module.exports;
})();
const engine=(()=>{
const module={exports:{}};
'use strict';
// Keep the shipped preview immutable. Use its matcher between verified time anchors.
const {diff: compareWindow} = baseline;
const {inspectCaptions} = audit;

function cues(source) {
  if (/[\0\uFFFD]/.test(source)) throw Error('Invalid UTF-8');
  const blocks = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n[ \t]*\n+/);
  return inspectCaptions(source, 12).map(({start,end}, i) => {
    if (start === undefined) throw Error('Invalid timing');
    const raw = blocks[i];
    const lines = raw.trim().split('\n');
    const text = lines.slice(/^\d+$/.test(lines[0].trim()) ? 2 : 1).join('\n').normalize('NFC');
    return {raw, text, start, end};
  });
}

function unique(rows, key) {
  const index = new Map();
  rows.forEach((row,i) => {
    if (!row.text) return;
    const id = key(row);
    index.set(id, index.has(id) ? -1 : i);
  });
  return index;
}

// Only infer a global offset with three distinct, independently identifiable
// lines and at least 80% support. Both endpoints must move by the same amount.
function offset(a,b) {
  const first = unique(a, r=>r.text), last = unique(b, r=>r.text);
  const votes = new Map();
  let total = 0;
  for (const [text,i] of first) {
    const j = last.get(text);
    if (i < 0 || !(j >= 0)) continue;
    total++;
    const delta = b[j].start - a[i].start;
    if (delta === b[j].end - a[i].end) votes.set(delta, (votes.get(delta)||0)+1);
  }
  for (const [delta,count] of votes) if (count >= 3 && count*5 >= total*4) return delta;
  return 0;
}

// Look only between exact anchors. An extra caption may occupy a gap,
// but it must not compete with another cue for either endpoint.
function shiftedPairs(x,y,shift) {
  if (!shift || !x.length || !y.length) return null;
  const ordered = rows => rows.every((r,k)=>r.text && (!k || rows[k-1].end<=r.start));
  if (!ordered(x) || !ordered(y)) return null;
  const pairs=[];
  let i=0,j=0;
  while (i<x.length && j<y.length) {
    const a=x[i], b=y[j];
    const start=a.start+shift, end=a.end+shift;
    if (end<=b.start) { i++; continue; }
    if (b.end<=start) { j++; continue; }
    const ds=Math.abs(start-b.start), de=Math.abs(end-b.end);
    const shorter=Math.min(end-start,b.end-b.start);
    // Any competing overlap, or two changed endpoints, invalidates
    // the shortcut for the whole window. Fall back to ordered matching.
    if ((ds && de) || Math.max(ds,de)>Math.min(250,shorter/4) ||
        (i+1<x.length && x[i+1].start+shift<b.end) ||
        (j+1<y.length && y[j+1].start<end)) return null;
    pairs.push([i++,j++]);
  }
  return pairs.length ? pairs : null;
}

// Each group must fill its own span.
// Keep word boundaries (including Korean spacing) and all punctuation.
function group(x,y,shift,ordered) {
  if (Math.min(x.length,y.length)!==1 || Math.max(x.length,y.length)<2) return null;
  const split=x.length===1, parts=split?y:x, whole=split?x[0]:y[0];
  const clean=r=>r.text.trim().replace(/\s+/gu,' ');
  if (parts.some(r=>!clean(r)) || parts.map(clean).join(' ')!==clean(whole)) return null;
  const startMs=y[0].start-x[0].start;
  const endMs=y[y.length-1].end-x[x.length-1].end;
  if (!ordered) return {type:'review',reason:'timeline_order_or_overlap'};
  if (startMs!==shift || endMs!==shift) return {type:'review',reason:'outer_timing'};
  if (parts.some((r,k)=>k && parts[k-1].end!==r.start))
    return {type:'review',reason:'internal_gap'};
  return {type:split?'split':'merge',startMs,endMs};
}

// Ordered, non-overlapping cues allow a linear sweep. A shared start and
// matching outer end isolate a group even when the next cue also changed.
function* spans(a,b,i,j,p,q,shift) {
  while (i<p && j<q) {
    const delta=a[i].start+shift-b[j].start;
    if (delta<0) { i++; continue; }
    if (delta>0) { j++; continue; }
    const end=Math.max(a[i].end+shift,b[j].end);
    const u=i,v=j;
    while (i<p && a[i].end+shift<=end) i++;
    while (j<q && b[j].end<=end) j++;
    if (a[i-1].end+shift!==end || b[j-1].end!==end || (i===u+1 && j===v+1)) continue;
    const match=group(a.slice(u,i),b.slice(v,j),shift,true);
    if (match) yield [u,v,{...match,before:u+1,beforeEnd:i,after:v+1,afterEnd:j}];
  }
}

// Check the remaining many-to-many window only after extracting individual
// splits and merges. Keep text edits, whitespace-only edits and retiming separate.
function resegment(x,y,shift) {
  const words=rows=>rows.map(r=>r.text.trim().replace(/\s+/gu,' '));
  const left=words(x),right=words(y);
  if (left.includes('') || right.includes('')) return null;
  if (left.length===right.length && left.every((line,k)=>line===right[k])) return null;
  if (left.join(' ')!==right.join(' ')) return null;
  const startMs=y[0].start-x[0].start, endMs=y.at(-1).end-x.at(-1).end;
  if (startMs!==shift || endMs!==shift) return {type:'review',reason:'outer_timing'};
  const gap=rows=>rows.some((r,k)=>k && rows[k-1].end!==r.start);
  if (gap(x) || gap(y)) return {type:'review',reason:'internal_gap'};
  return {type:'resegment',startMs,endMs};
}

function describeReviews(report) {
  const reasons={};
  for (const item of report.changes) {
    if (item.type!=='review') continue;
    // The baseline matcher only emits review at its matrix size limit.
    item.reason ??= 'alignment_limit';
    reasons[item.reason]=(reasons[item.reason]||0)+1;
  }
  report.reviewReasons=reasons;
  return report;
}

// Format elapsed SRT time without wrapping at midnight.
function stamp(ms) {
  const pad=(n,width=2)=>String(n).padStart(width,'0');
  return pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+
    pad(Math.floor(ms/1000)%60)+','+pad(ms%1000,3);
}

function timeRange(rows,first,last,includeGaps) {
  if (first==null) return null;
  let start=Infinity,end=-Infinity;
  const gaps=[];
  for (let i=first-1;i<(last??first);i++) {
    if (includeGaps && i>=first && rows[i].start>rows[i-1].end) {
      const from=rows[i-1].end,to=rows[i].start;
      gaps.push({afterCue:i,start:stamp(from),end:stamp(to),durationMs:to-from});
    }
    start=Math.min(start,rows[i].start);
    end=Math.max(end,rows[i].end);
  }
  const range={start:stamp(start),end:stamp(end)};
  if (gaps.length) range.gaps=gaps;
  return range;
}

// With sorted starts, the greatest earlier end and the next start tell us
// whether each cue touches an overlap. Prefix counts make range checks O(1).
function timeline(rows,details) {
  const conflicts=new Uint32Array(rows.length+1);
  const partners=details ? new Int32Array(rows.length).fill(-1) : null;
  let latestEnd=0,latestIndex=-1;
  for (let k=0;k<rows.length;k++) {
    const {start,end}=rows[k];
    if (k && start<rows[k-1].start) {
      return {
        safe:()=>false,
        explain:()=>({kind:'order',cues:[k,k+1],
          previousStart:stamp(rows[k-1].start),currentStart:stamp(start)})
      };
    }
    let partner=-1;
    if (start<latestEnd) partner=latestIndex;
    else if (k+1<rows.length && end>rows[k+1].start) partner=k+1;
    if (partners) partners[k]=partner;
    conflicts[k+1]=conflicts[k]+Number(partner!==-1);
    if (end>latestEnd) {latestEnd=end;latestIndex=k;}
  }
  return {
    safe:(from,to)=>conflicts[to]===conflicts[from],
    explain(first,last=first) {
      for (let k=first-1;k<last;k++) {
        const other=partners[k];
        if (other<0) continue;
        const u=Math.min(k,other),v=Math.max(k,other);
        const start=rows[v].start,end=Math.min(rows[u].end,rows[v].end);
        return {kind:'overlap',cues:[u+1,v+1],start:stamp(start),end:stamp(end),durationMs:end-start};
      }
    }
  };
}

function diff(before,after,{groups=false,times=false}={}) {
  const a = cues(before), b = cues(after);
  function finish(report) {
    if (times) for (const row of report.changes) {
      const includeGaps=row.reason==='internal_gap' || row.reason==='outer_timing';
      row.beforeTime=timeRange(a,row.before,row.beforeEnd,includeGaps);
      row.afterTime=timeRange(b,row.after,row.afterEnd,includeGaps);
      if (row.reason==='outer_timing') {
        // Group review ranges are inclusive and ordered. Keep observed changes
        // separate from deviations relative to the inferred export offset.
        const startMs=b[row.after-1].start-a[row.before-1].start;
        const endMs=b[row.afterEnd-1].end-a[row.beforeEnd-1].end;
        row.edges={
          startMs,endMs,offsetMs:shift,
          residualStartMs:startMs-shift,residualEndMs:endMs-shift,
          durationChangeMs:endMs-startMs
        };
      }
      if (row.reason==='timeline_order_or_overlap') {
        const leftConflict=timelineA.explain(row.before,row.beforeEnd);
        const rightConflict=timelineB.explain(row.after,row.afterEnd);
        if (leftConflict) row.beforeConflict=leftConflict;
        if (rightConflict) row.afterConflict=rightConflict;
      }
    }
    return groups ? describeReviews(report) : report;
  }
  const shift = offset(a,b);
  const timelineA=groups && timeline(a,times), timelineB=groups && timeline(b,times);
  const allowGroups=(i,j,p,q)=>groups && timelineA.safe(i,p) && timelineB.safe(j,q);
  const key = (r,d) => (r.start+d)+','+(r.end+d)+':'+r.text;
  const left = unique(a,r=>key(r,shift)), right = unique(b,r=>key(r,0));
  const anchors = [];
  for (const [id,i] of left) {
    const j = right.get(id);
    if (i < 0 || !(j >= 0)) continue;
    // A reorder invalidates the ordered time-anchor shortcut.
    if (anchors.length && anchors[anchors.length-1][1] >= j) {
      const report=compareWindow(before,after);
      if(groups) Object.assign(report.counts,{split:0,merge:0,resegment:0});
      return finish(report);
    }
    anchors.push([i,j]);
  }

  const counts = {unchanged:0,added:0,removed:0,text:0,timing:0,both:0,review:0};
  if(groups) Object.assign(counts,{split:0,merge:0,resegment:0});
  const changes = [];
  let i=0,j=0;
  // When one identical occurrence disappears, selecting a particular copy
  // would imply a precision the timestamps and text do not support.
  function duplicateReview(x,y,firstA,firstB) {
    const detailed=groups && times;
    const balance=new Map();
    for (const [k,r] of x.entries()) {
      const id=key(r,shift);
      const pair=balance.get(id) || {m:0,n:0};
      pair.m++;
      if (detailed) (pair.left ??= []).push(firstA+k);
      balance.set(id,pair);
    }
    for (const [k,r] of y.entries()) {
      const pair=balance.get(key(r,0));
      if (!pair) continue;
      pair.n++;
      if (detailed) (pair.right ??= []).push(firstB+k);
    }
    const duplicates=[];
    const side=(positions,rows)=>{
      const cue=rows[positions[0]-1];
      return {cues:positions,count:positions.length,start:stamp(cue.start),end:stamp(cue.end)};
    };
    for (const pair of balance.values()) {
      if (!pair.n || pair.m===pair.n) continue;
      if (!detailed) return groups ? {reason:'duplicate_timing'} : {};
      duplicates.push({before:side(pair.left,a),after:side(pair.right,b)});
    }
    return duplicates.length ? {reason:'duplicate_timing',duplicates} : null;
  }
  const source = rows => rows.map(r=>r.raw).join('\n\n');
  const boundaries=[];
  function addResidual(p,q) {
    if (p-i>1 && q-j>1 && allowGroups(i,j,p,q)) {
      const match=resegment(a.slice(i,p),b.slice(j,q),shift);
      if (match) {
        boundaries.push([i,j,{...match,before:i+1,beforeEnd:p,after:j+1,afterEnd:q}]);
        return;
      }
    }
    if (shift && i<p && j<q) {
      const pairs=shiftedPairs(a.slice(i,p),b.slice(j,q),shift);
      if (pairs) for (const [u,v] of pairs) boundaries.push([i+u,j+v]);
    }
  }
  for (const [p,q] of [...anchors,[a.length,b.length]]) {
    if (i<p && j<q && allowGroups(i,j,p,q)) {
      for (const [u,v,span] of spans(a,b,i,j,p,q,shift)) {
        addResidual(u,v);
        boundaries.push([u,v,span]);
        i=span.beforeEnd;
        j=span.afterEnd;
      }
    }
    addResidual(p,q);
    boundaries.push([p,q]);
    i=p+1; j=q+1;
  }
  i=0; j=0;
  for (const [p,q,span] of boundaries) {
    if (i < p && j < q) {
      const x=a.slice(i,p), y=b.slice(j,q);
      const match=groups && group(x,y,shift,allowGroups(i,j,p,q));
      const duplicate=!match && duplicateReview(x,y,i+1,j+1);
      if (match) {
        counts[match.type]++;
        changes.push({...match,before:i+1,beforeEnd:p,after:j+1,afterEnd:q});
      } else if (duplicate) {
        counts.review++;
        changes.push({type:'review',...duplicate,before:i+1,beforeEnd:p,after:j+1,afterEnd:q});
      } else {
        const part = compareWindow(source(x),source(y));
        for (const name of Object.keys(counts)) counts[name] += part.counts[name] ?? 0;
        for (const item of part.changes) {
          for (const field of ['before','beforeEnd']) if (item[field]!=null) item[field]+=i;
          for (const field of ['after','afterEnd']) if (item[field]!=null) item[field]+=j;
          changes.push(item);
        }
      }
    } else {
      for (; i<p; i++) {
        changes.push({type:'removed',before:i+1,after:null});
        counts.removed++;
      }
      for (; j<q; j++) {
        changes.push({type:'added',before:null,after:j+1});
        counts.added++;
      }
    }
    if (span) {
      counts[span.type]++;
      changes.push(span);
      i=span.beforeEnd;
      j=span.afterEnd;
      continue;
    }
    if (p===a.length) break;
    const startMs=b[q].start-a[p].start, endMs=b[q].end-a[p].end;
    const moved=startMs!==0 || endMs!==0;
    const type=a[p].text===b[q].text ? (moved?'timing':'unchanged') : (moved?'both':'text');
    counts[type]++;
    if (type!=='unchanged') changes.push({type,before:p+1,after:q+1,startMs,endMs});
    i=p+1;
    j=q+1;
  }
  const report={before:a.length,after:b.length,counts,changes};
  return finish(report);
}
module.exports={diff};

return module.exports;
})();
const report=(()=>{
const module={exports:{}};
'use strict';

// Only consume the structured comparison. No source captions or file paths.
function renderReport(report,language,reviewOnly=false,stage=0,offset=0) {
  const t=(ko,en)=>language==='ko'?ko:en;
  const labels={
    unchanged:t('유지','Unchanged'),added:t('추가','Added'),removed:t('삭제','Removed'),
    text:t('문구','Text'),timing:t('시간','Timing'),both:t('문구와 시간','Text and timing'),
    split:t('분할','Split'),merge:t('병합','Merge'),resegment:t('재분할','Resegmented'),
    review:t('검토 구간','Review ranges')
  };
  const issues={
    internal_gap:t('중간 공백','Internal gap'),outer_timing:t('구간 경계 변화','Outer timing'),
    timeline_order_or_overlap:t('순서 또는 겹침','Order or overlap'),
    duplicate_timing:t('동일 시각 중복','Identical copies'),
    alignment_limit:t('비교 범위 초과','Alignment limit')
  };
  const reasons={
    internal_gap:t('자막 사이의 공백이 의도된 것인지 들어보세요.','Listen for a deliberate pause between cues.'),
    outer_timing:t('전체 이동을 감안해 양 끝 시각을 확인하세요.','Check both edges after the export shift.'),
    timeline_order_or_overlap:t('자막 겹침과 시작 순서를 확인하세요.','Check overlaps and the order of cue starts.'),
    duplicate_timing:t('동일 시각에 반복된 대사를 원음과 대조하세요.','Check identical copies against the audio.'),
    alignment_limit:t('기준 대사 주변을 짧게 나눠 다시 비교하세요.','Compare shorter sections around a known match.')
  };
  const names=[t('원본','Original'),t('중간본','Intermediate'),t('최종본','Final')];
  const original=stage ? names[stage-1] : names[0];
  const revision=stage ? names[stage] : t('수정본','Revision');
  const phase=stage?t(stage+'단계','Stage '+stage):'';
  const lines=[stage?phase+' · '+original+' → '+revision:t('Caption Diff · 자막 비교','Caption Diff · Caption comparison'),
    original+' '+report.before+' → '+revision+' '+report.after,
    Object.entries(labels).map(([key,label])=>label+' '+report.counts[key]).join(' · '),
    t('시각은 SRT 기준입니다. 자동 추정 결과를 원음과 대조하세요.',
      'Times follow the SRT files. Verify estimated matches against the audio.')];
  const delta=n=>(n>0?'+':'')+n+' ms';
  const range=r=>r.start+' → '+r.end;
  const sides=[['before',original],['after',revision]];
  for (const [reason,n] of Object.entries(report.reviewReasons)) lines.push(issues[reason]+' '+n);
  // A heavy recut can leave no ambiguous groups but many unmatched cues.
  // This is a manual spot-check prompt, not a change to matching or exit codes.
  const unmatched=report.counts.added+report.counts.removed;
  if (unmatched>=50 && 4*unmatched>=report.before+report.after) {
    lines.push(t('대규모 편집 가능성 · 추가·삭제가 많습니다. 검토 구간 수와 별개로 중간 수정본을 비교하고 처음·중간·끝을 원음과 대조하세요.',
      'Large edit possible · Many cues were added or removed. Even with no flagged ranges, compare intermediate versions and check the start, middle and end against the audio.'));
  }
  if (!report.changes) return lines.join('\n');
  lines.push('',reviewOnly?t('검토 대상만','Review only'):t('전체 변경','All changes'));
  if (!report.changes.length) lines.push(reviewOnly?t('검토 대상 없음','No ranges flagged'):t('변경 없음','No changes'));
  for (const [index,row] of report.changes.entries()) {
    lines.push('',(offset+index+1)+'. '+(stage?phase+' · ':'')+(row.reason?reasons[row.reason]:labels[row.type]));
    for (const [key,name] of sides) {
      const pos=row[key],end=row[key+'End'],time=row[key+'Time'];
      if (pos==null) continue;
      lines.push(name+' #'+pos+(end>pos?'–'+end:'')+' · '+range(time));
      for (const gap of time.gaps||[]) lines.push('  '+t('공백','Gap')+' #'+gap.afterCue+' → #'+(gap.afterCue+1)+' · '+range(gap)+' · '+gap.durationMs+' ms');
      const c=row[key+'Conflict'];
      if (c) lines.push('  #'+c.cues.join(' / #')+' · '+(c.kind==='order'?
        t('시작 순서 역전','Reversed starts')+' '+c.previousStart+' → '+c.currentStart:
        t('겹침','Overlap')+' '+range(c)+' · '+c.durationMs+' ms'));
    }
    for (const [i,pair] of (row.duplicates||[]).entries()) {
      lines.push(t('중복 묶음 ','Duplicate set ')+(i+1));
      for (const [key,name] of sides) {
        const copy=pair[key];
        lines.push('  '+name+' × '+copy.count+' · #'+copy.cues.join(', #')+' · '+range(copy));
      }
    }
    const timing=row.edges||row;
    if (timing.startMs!=null) lines.push(t('시작 / 종료 변화','Start / end change')+' '+delta(timing.startMs)+' / '+delta(timing.endMs));
    if (row.edges) {
      const e=row.edges;
      lines.push(t('전체 이동 추정','Estimated shift')+' '+delta(e.offsetMs),
        t('이동 제외 시작 / 종료','Residual start / end')+' '+delta(e.residualStartMs)+' / '+delta(e.residualEndMs),
        t('구간 길이 변화','Duration change')+' '+delta(e.durationChangeMs));
    }
  }
  return lines.join('\n');
}
function renderStages(stages,language,reviewOnly=false) {
  const intro=language==='ko'
    ? 'Caption Diff · 단계별 비교\n같은 자막이 두 단계에 모두 포함될 수 있습니다. 각 단계의 건수를 따로 확인하세요.'
    : 'Caption Diff · Compare versions\nA cue can change twice. Read each stage separately.';
  return [intro,renderReport(stages[0],language,reviewOnly,1),
    renderReport(stages[1],language,reviewOnly,2,stages[0].changes?.length ?? 0)].join('\n\n');
}
module.exports={renderReport,renderStages};

return module.exports;
})();
// Run as a dedicated worker. No source text or exception details leave it.
self.onmessage=event=>{
  try {
    const {before,after,intermediate,language,view='all'}=event.data;
    if (!['ko','en'].includes(language) || !['all','review','summary'].includes(view))
      throw Error();
    const staged=intermediate!==undefined;
    const inputs=staged?[before,intermediate,after]:[before,after];
    for (const source of inputs) {
      if (typeof source!=='string' || !source.length || source.length>2000000 ||
          new TextEncoder().encode(source).length>2000000) throw Error();
    }
    const results=inputs.slice(1).map((right,index)=>{
      const result=engine.diff(inputs[index],right,{groups:true,times:view!=='summary'});
      if (view==='review') result.changes=result.changes.filter(c=>c.type==='review');
      if (view==='summary') delete result.changes;
      return result;
    });
    const reply=staged
      ? {ok:true,stages:results.map(r=>r.counts),text:report.renderStages(results,language,view==='review')}
      : {ok:true,counts:results[0].counts,text:report.renderReport(results[0],language,view==='review')};
    // One item per numbered report heading, after filtering. No dialogue or filenames.
    if(event.data.timeline===true && view!=='summary') {
      const span=time=>time ? {
        start:time.start,end:time.end,
        gaps:(time.gaps||[]).map(g=>[g.start,g.end,g.durationMs])
      } : null;
      reply.timeline=results.flatMap((r,stage)=>r.changes.map(row=>({
        stage,type:row.type,before:span(row.beforeTime),after:span(row.afterTime)
      })));
    }
    self.postMessage(reply);
  } catch {
    self.postMessage({ok:false});
  }
};

})();
