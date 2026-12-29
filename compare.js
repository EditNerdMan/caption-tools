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
  if (typeof module === 'object') { module.exports = {compare, read, entries, entryIndex, layout, hit}; return; }
  const by = id => document.getElementById(id);
  const en = document.documentElement.lang === 'en';
  const msg = (a,b) => en ? a : b;
  // A slow file must never overwrite a newer edit, result, sample or reset.
  function bindSingleFile() {
    const file=by('file'),source=by('source'),out=by('out'),limit=by('limit');
    let revision=0;
    const runButton=by('run');
    function cancel() {
      revision++;
      runButton.disabled=false;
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
    source.oninput=cancel;
    limit.oninput=()=>{out.textContent='';};
    file.onchange=async ()=>{
      const id=++revision,selected=file.files[0];
      runButton.disabled=!!selected;
      if(!selected){out.textContent='';return;}
      out.textContent=msg('Reading locally…','기기에서 읽는 중…');
      let text;
      try { text=await read(selected); }
      catch(error) {
        if(id!==revision)return;
        runButton.disabled=false;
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
      source.value=text;
      inspect();
    };
    by('clear').onclick=()=>{cancel();source.value='';};
    by('demo').onclick=()=>{cancel();source.value=en?englishSample:exampleSRT;inspect();};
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
  function draw() {
    if(!chart || panel.hidden)return;
    const {low,high,lanes,names,items}=chart;
    const width=track.clientWidth,height=top+names.length*rowHeight+4;
    if(width<=left+8)return;
    const scale=Math.min(window.devicePixelRatio||1,3);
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
      for(const b of lanes[i]) {
        b.x=Math.min(x(b.start),left+span-3);
        b.right=Math.max(b.x+3,x(b.end));
        ctx.fillStyle=b.type==='review'?'#ffd363':b.type==='timing'?'#55e2ce':
          ['added','removed'].includes(b.type)?'#ff987e':'#b4a0ff';
        ctx.fillRect(b.x,y+4,b.right-b.x-1,20);
        ctx.fillStyle='#10252c';
        for(const [a,z] of b.gaps)ctx.fillRect(x(a),y+4,Math.max(1,x(z)-x(a)),20);
        if(b.index===current)active=b;
      }
      if(active) {
        ctx.strokeStyle='white';
        ctx.lineWidth=2;
        ctx.strokeRect(active.x-1,y+2,active.right-active.x+1,24);
      }
    });
    const item=items[current];
    info.textContent=item?[headings[current].title,...['before','after'].flatMap((key,i)=>
      item[key]?[names[2*item.stage+i]+' '+item[key].start+' → '+item[key].end,
        ...item[key].gaps.map(g=>msg('Gap ','공백 ')+g[2]+' ms')]:[])].join(' · '):'';
  }
  function showMap(items,staged) {
    if(!track?.getContext || !items?.length || items.length!==headings.length)return;
    const names=staged?msg(['1 Original','1 Interim','2 Interim','2 Final'],
      ['1 원본','1 중간본','2 중간본','2 최종본']):msg(['Original','Revision'],['원본','수정본']);
    chart={...layout(items),items,names};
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
      if(!chart)return;
      const rect=track.getBoundingClientRect();
      const lane=Math.floor((event.clientY-rect.top-top)/rowHeight);
      const index=hit(chart.lanes[lane]||[],event.clientX-rect.left,current);
      if(index>=0)move(0,index);
    };
  }
  function setEntry(value) {
    if(!number)return;
    number.value=value;
    number.removeAttribute?.('aria-invalid');
  }
  function move(step,target) {
    if (!visibleReport() || !headings.length) return;
    const text=details.textContent;
    if (!step && target===undefined) {
      setEntry('');
      current=-1;
      draw();
      details.textContent=text;
      details.scrollTop=0;
      position.textContent=msg('Report summary','보고서 요약');
      return;
    }
    const n=headings.length;
    current=target ?? (current<0?(step>0?0:n-1):(current+step+n)%n);
    draw();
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
    chart=null;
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
