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
    if (!file || file.size > 2000000 || !file.size) throw Error('size');
    return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  }
  if (typeof module === 'object') { module.exports = {compare, read}; return; }
  const by = id => document.getElementById(id);
  const en = document.documentElement.lang === 'en';
  const msg = (a,b) => en ? a : b;
  const inputs = [by('cmp-a'),by('cmp-b')];
  const result = by('cmp-report'), copy = by('cmp-copy'), status = by('cmp-status');
  let generation = 0;
  function clear() {
    generation++;
    stopDetails();
    result.hidden = copy.disabled = true;
    result.textContent = status.textContent = '';
  }
  const details=by('diff-report'), note=by('diff-status');
  const navigation=by('diff-nav');
  const actions=by('diff-actions'), feedback=by('diff-feedback');
  let worker=null, activeDemo=null;
  const visibleReport=()=>!details.hidden && !!details.textContent;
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
        link.download=['caption-diff',en?'en':'ko',activeDemo?'sample':'files',
          by('diff-only').checked?'review':'all'].join('-')+'.txt';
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
    if(actions){actions.hidden=true;feedback.textContent='';}
    if(navigation)navigation.hidden=true;
    details.hidden=true;
    details.textContent=note.textContent='';
  }
  const samplePair=[
    '1\n00:00:00,000 --> 00:00:02,000\nOpen the gate\n\n2\n00:00:02,000 --> 00:00:03,000\nReady\n\n3\n00:00:03,000 --> 00:00:04,000\nGo\n\n4\n00:00:04,000 --> 00:00:05,000\nnow',
    '1\n00:00:00,000 --> 00:00:01,000\nOpen\n\n2\n00:00:01,120 --> 00:00:02,000\nthe gate\n\n3\n00:00:02,000 --> 00:00:03,000\nReady\n\n4\n00:00:03,000 --> 00:00:05,000\nGo now'
  ];
  async function analyze(demo) {
    clear();
    const id=generation;
    const files=inputs.map(input=>input.files[0]);
    if(!demo && files.some(f=>!f)) {
      note.textContent=msg('Select the original and revision above.','위에서 원본과 수정본을 선택하세요.');
      return;
    }
    activeDemo=demo;
    const fail=()=>{
      if(id!==generation)return;
      stopDetails();
      note.textContent=msg('Check UTF-8, timing and the 2 MB limit. Try the sample if the problem persists.',
        'UTF-8 형식, 자막 시각과 2MB 제한을 확인하세요. 계속 실패하면 예시로 테스트하세요.');
    };
    note.textContent=msg('Comparing on this device…','이 기기에서 비교하는 중…');
    try {
      const [before,after]=demo?samplePair:await Promise.all(files.map(read));
      if (id!==generation)return;
      const job=worker=new Worker('caption-diff-worker.js');
      job.onerror=job.onmessageerror=fail;
      job.onmessage=({data})=>{
        if(id!==generation || job!==worker)return;
        if(!data?.ok)return fail();
        stopDetails();
        activeDemo=demo;
        details.textContent=data.text;
        details.scrollTop=0;
        details.hidden=false;
        if(navigation)navigation.hidden=false;
        if(actions)actions.hidden=false;
        const count=data.counts.review;
        const source=demo?msg('Sample','예시'):msg('Selected files','선택 파일');
        const scope=by('diff-only').checked?msg('Review only','검토 대상만'):msg('All changes','전체 변경');
        const summary=msg(count===1?'1 range needs review':count+' ranges need review','검토 구간 '+count+'건');
        note.textContent=[msg('Analysis complete','분석 완료'),source,scope,summary].join(' · ');
      };
      job.postMessage({before,after,language:en?'en':'ko',view:by('diff-only').checked?'review':'all'});
    } catch { fail(); }
  }
  by('diff-run').onclick=()=>analyze(false);
  by('diff-example').onclick=()=>analyze(true);
  by('diff-only').onchange=()=>{if(activeDemo!==null)return analyze(activeDemo);};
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
  for (const input of inputs) input.onchange = clear;
  by('limit').addEventListener('input',clear);
  by('cmp-run').onclick = async () => {
    clear();
    const id = generation;
    const files = inputs.map(input => input.files[0]);
    if (files.some(f=>!f)) {
      status.textContent = msg('Select both files first.','원본과 수정본을 모두 선택하세요.');
      return;
    }
    status.textContent = msg('Reading locally…','기기에서 읽는 중…');
    try {
      const texts = await Promise.all(files.map(read));
      if (id === generation) show(...texts);
    } catch { if (id === generation) error(); }
  };
  by('cmp-reset').onclick = () => {
    clear();
    by('diff-only').checked=false;
    for (const input of inputs) input.value = '';
  };
  by('cmp-example').onclick = () => {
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
