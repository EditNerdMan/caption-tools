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
    result.hidden = copy.disabled = true;
    result.textContent = status.textContent = '';
  }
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
