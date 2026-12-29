# EditNerdMan Caption Tools
**Broadcast editing & Premiere automation**

### Caption Translate QC · 다국어 번역 자막 검수

[Compare translations](https://editnerdman.github.io/caption-tools/check-en.html#translate) · [한영 자막 검수 실습](https://editnerdman.github.io/caption-tools/check.html#translate)

Use **Korean → English example** or choose a source and a translation (plain UTF-8 SRT, up to 2 MB and 10,000 cues per file). Select an editable target speed and timing tolerance. For consistent names, enter up to 50 literal pairs such as `서울=Seoul`. Select a result time to preview both tracks in Caption Player. The full and review-only TXT reports omit dialogue, glossary contents and filenames.

- Matching uses overlap of at least half the shorter cue. Splits, merges and unmatched ranges need human review. A large offset can cause misleading matches. Timing tolerance applies to matched outer edges only.
- Speed presets are examples. Length checks use a ratio over 3× when the longer side has at least 12 normalized characters. Checks compare common numeric forms, year-first dates and common English month names, amounts, measurements and case-insensitive glossary substrings. Locale-specific punctuation, conversions, spelling and inflection can produce false positives or missed issues. This tool does not evaluate meaning.

**한영 예시 보기** 또는 원문과 번역본 SRT 두 개를 선택하세요. 일반 UTF-8 SRT를 파일당 2MB, 1만 구간까지 지원합니다. 언어별 속도는 조정 가능한 예시입니다. 용어는 `서울=Seoul` 형식으로 최대 50쌍까지 등록합니다. 결과의 시각 버튼을 누르면 Caption Player에서 두 언어를 함께 볼 수 있습니다. TXT에는 대사·용어집·파일명을 넣지 않습니다.

짧은 자막의 절반 이상이 겹치면 대응 구간으로 묶습니다. 허용치는 대응 구간의 바깥 시작과 종료 시각에 적용합니다. 한쪽이 12자 이상이고 길이 차이가 3배를 넘으면 확인 후보로 표시합니다. 전체 시각이 밀린 파일이나 분할·병합은 직접 대조하세요. 연도부터 쓰는 날짜와 일반적인 영문 월 표기, 일부 통화와 단위, 숫자 및 대소문자를 구분하지 않는 부분 문자열 기준의 용어를 비교합니다. 단위 환산·지역별 숫자 표기·활용형·번역 의미의 정확성은 사람이 확인해야 합니다.

### Caption Player · 영상 동기 미리보기

[Open Caption Player](https://editnerdman.github.io/caption-tools/check-en.html#player) · [한국어 플레이어](https://editnerdman.github.io/caption-tools/check.html#player)

1. Choose a local video and load a UTF-8 SRT in the checker. Playback uses the browser's own codecs. Start with H.264 MP4. Both files stay local. The player uses elapsed media time starting at zero.
2. Select **Find repairs** and **Preview #** on a cue. Toggle edits while playing or paused. Switch **Before / After** at the same video time. Read cue duration and characters per second beside the video.
3. Select a timeline bar to seek to that side of the edit. Switch before and after within its stage. **Loop ±1 s** repeats the selected span with one second on each side where available. Continue taking notes in Caption Review. **Pin on desktop** keeps the player visible on larger screens.
4. Match the FPS selector to your media. Steps use elapsed seconds and may differ from decoded frames, especially at variable frame rates. The inline overlay shows up to four active cues as plain text. Long text can be clipped. It is a preview only and is never burned into the movie.

로컬 영상과 UTF-8 SRT를 불러오세요. 브라우저가 지원하는 영상 형식이 필요하며 H.264 MP4를 권장합니다. 영상과 자막은 기기에서 처리하고 영상 시작을 0초로 봅니다.

**수정 제안 찾기**에서 **영상 보기**를 누르세요. 체크한 변경 사항은 재생 중이나 일시정지 상태에서 바로 반영됩니다. **수정 전 / 수정 후**를 눌러 같은 시각에서 대조하고 자막 길이와 초당 글자 수를 확인하세요. 타임라인 막대를 누르면 해당 단계와 시각으로 이동합니다. **앞뒤 1초 반복**으로 구간을 반복하며 Caption Review에 메모할 수 있습니다. 큰 화면에서는 **PC 상단 고정**을 선택하세요.

프레임 이동은 선택한 FPS를 시간으로 환산합니다. 가변 프레임 영상은 오차가 생길 수 있습니다. 동시 자막은 최대 4개를 일반 텍스트로 표시하며 긴 자막은 화면에서 잘릴 수 있습니다. 영상에는 자막을 합성하거나 저장하지 않습니다.

### Caption Repair · 선택적 SRT 복구

[Open Caption Repair](https://editnerdman.github.io/caption-tools/check-en.html#repair) · [한국어로 자막 복구](https://editnerdman.github.io/caption-tools/check.html#repair)

Use **Try repair sample** or load a UTF-8 SRT above the panel, then choose **Find repairs**. Numbering and unambiguous time formatting are preselected. Compare each preview before selecting whitespace cleanup, overlap trimming or short-cue extension. Check the result against audio and cuts. A report lists applied edits and remaining checks without dialogue, notes or filenames. Downloads use UTF-8 with LF line endings. The original stays untouched.

- Maximum 2 MB and 10,000 cues. Use plain SRT with an optional numeric index and an arrow between timestamps. Fractional seconds accept a comma or period and one to three digits. Ambiguous blocks, invalid durations and missing boundaries require manual editing.
- Overlap trimming leaves at least 500 ms. Short cues may extend to one second or the next start, whichever comes first. Timing proposals require strictly increasing starts and a following cue. Whitespace cleanup keeps dialogue line breaks and skips markup lines.
- From Caption Review, use **Review fixes on revision / final** to locate cues contained in final-stage “Needs changes” ranges. Earlier stages and deletions need separate review. Selections apply across pages and filters. Changing the source or review decisions can clear the current plan. Repair choices are separate from saved review JSON.

**복구 예시 보기**를 누르거나 위에서 UTF-8 SRT를 불러와 **수정 제안 찾기**를 누르세요. 번호와 시간 표기만 기본 선택됩니다. 공백 정리와 시간 조정은 전후를 대조하고 선택하세요. 필터와 페이지 밖의 선택도 함께 저장됩니다. 원본은 유지되며 별도 UTF-8 SRT(LF)와 대사·메모·파일명이 없는 수정 기록을 받을 수 있습니다.

최대 2MB, 1만 구간의 일반 SRT를 지원합니다. 시각 해석이 모호하거나 자막 구분이 빠진 경우 직접 수정해야 합니다. 시작 시각이 모두 증가할 때만 시간 조정을 제안합니다. 겹침 단축은 최소 500ms를 남기고 짧은 자막은 다음 시작 시각을 넘지 않는 범위에서 최대 1초 길이로 연장합니다. 마지막 자막의 길이는 유지합니다. 공백 정리는 대사 줄바꿈과 태그가 있는 줄을 유지합니다.

Caption Review의 **수정본·최종본 복구 제안 보기**는 마지막 단계에서 ‘수정 필요’로 표시한 수정 후 시간 범위에 포함되는 자막을 찾습니다. 삭제된 자막과 앞 단계는 따로 확인하세요. 원본이나 검토 상태가 바뀌면 제안이 초기화될 수 있습니다. 복구 선택은 검토 JSON에 저장되지 않습니다.

### Caption Diff · 자막 변경점 분석

### Caption Review · 검토 작업 저장과 복원

[Try Caption Review](https://editnerdman.github.io/caption-tools/check-en.html?sample=stages#diff) · [한국어 실습](https://editnerdman.github.io/caption-tools/check.html?sample=stages#diff)

1. Select a timeline bar or **Next unresolved**. Set a decision and enter a private note. Leave the field to record it. Reviewed and approved entries count as complete. Pending, needs changes and on hold remain open.
2. Choose **Save work · JSON** before changing files, switching report views or reloading. This unencrypted local file contains the full note history, including earlier versions. Keep it private. There is no server backup. Work files support up to 32 MiB.
3. Compare the same SRT contents in the same order and detailed report view. Choose **Restore work** and your JSON. The browser matches a SHA-256 fingerprint of the decoded inputs, view and timeline. A mismatch leaves current work intact. The fingerprint checks compatibility only. Use work files you trust.
4. Use **Team report** or **Unresolved** for a TXT handoff. Both include entry numbers, stage, status and SRT times across the report view, regardless of timeline filter. They exclude notes, filenames and dialogue. Summary mode has no timeline or review workspace.

막대를 누르거나 **다음 미해결**로 이동해 상태를 지정하세요. 메모는 입력란을 벗어나면 기록됩니다. 검토 완료와 승인은 완료로, 미검토·수정 필요·보류는 미해결로 집계합니다. 변경 이력의 번호를 누르면 해당 항목으로 돌아갑니다.

파일을 바꾸거나 보고서 보기를 전환하거나 새로고침하기 전에 **작업 저장 · JSON**을 누르세요. 이전 메모까지 담긴 암호화되지 않은 개인용 파일입니다. 자동 백업은 없으며 최대 32MiB까지 지원합니다. 같은 내용과 순서, 같은 상세 보고서 보기에서 **작업 복원**을 선택하세요. 줄바꿈 등 자막 내용이 달라지면 복원이 거부될 수 있습니다. 일치 확인은 작업 호환성 검사이므로 신뢰하는 파일만 사용하세요.

제작진에게는 **전달용 보고서 · TXT** 또는 **미해결 목록 · TXT**를 이용하세요. 현재 보고서의 항목 번호·단계·상태·시각을 담고 대사·파일명·개인 메모는 제외합니다. 타임라인 필터에 관계없이 적용되며 시각이 없는 요약 보기에서는 검토 기능이 숨겨집니다.

**Caption Timeline Pro** · [Try the interactive timeline](https://editnerdman.github.io/caption-tools/check-en.html?sample=stages#diff)

Select a change type, then choose **Mark & advance** to visit the next pending entry in report order. **Next pending** skips without marking. The density strip counts each entry once at its earliest start. Click the strip to zoom, drag to pan, or enter an SRT time such as `00:00:01.120` within the displayed dataset. The timeline filter leaves the full report and TXT unchanged. Using the full report controls can clear the filter. Marks live only in this view and reset when you rerun, change report view or reload.

**[한국어 타임라인 실습](https://editnerdman.github.io/caption-tools/check.html?sample=stages#diff)** · 유형을 고르고 **완료 후 다음**을 누르면 다음 미검토 항목으로 이동합니다. **다음 미검토**는 현재 항목을 완료 처리하지 않습니다. 변경 밀도는 항목마다 가장 이른 시작 시각으로 한 번씩 집계합니다. 밀도 막대를 눌러 확대하고 드래그로 이동하거나 변경 범위 안의 SRT 시각을 입력하세요. 타임라인 필터는 보고서와 TXT를 바꾸지 않습니다. 보고서에서 필터 밖 항목으로 이동하면 필터가 풀립니다. 검토 표시는 현재 화면에서만 유지되며 재분석, 보고서 보기 변경, 새로고침 시 초기화됩니다.

**Timeline tracks** · Select a bar to highlight its report entry. Each pair of tracks shows the two sides of an edit on the same SRT clock. The scale fits the displayed changes. A notch marks a reported internal gap. Click again to cycle overlapping entries, or use the report navigation below. Narrow changes have a minimum display width. Check exact times in the report. Summary mode and empty results hide the timeline.

**자막 변경 타임라인** · 막대를 선택하면 보고서의 해당 항목이 강조됩니다. 단계마다 수정 전후를 같은 SRT 눈금에 맞추고 표시된 변경 구간에 맞춰 확대합니다. 막대 안의 틈은 보고서가 감지한 중간 공백입니다. 겹친 항목은 반복 클릭하거나 보고서 아래 이동 버튼으로 확인하세요. 짧은 막대는 선택할 수 있게 넓혀 표시하므로 정확한 시각은 보고서에서 확인하세요. 요약 모드와 변경 내역이 없는 경우에는 타임라인이 숨겨집니다.

[Try three versions](https://editnerdman.github.io/caption-tools/check-en.html?sample=stages#diff) to see a 120 ms gap appear in the first edit and disappear in the second.

[세 버전 비교 실습](https://editnerdman.github.io/caption-tools/check.html?sample=stages#diff)에서 1단계에 생긴 120ms 공백이 2단계에서 어떻게 없어지는지 확인하세요.

[Inspect SRT edits in English](https://editnerdman.github.io/caption-tools/check-en.html#diff) · [한국어로 변경점 분석](https://editnerdman.github.io/caption-tools/check.html#diff)

Choose **Try a sample** to find a 120 ms gap and a merge. For your own edits, choose **Go to file selection**, select two UTF-8 SRT files (up to 2 MB and 10,000 cues each), then **Analyze selected files**. Select **Show review ranges only** to inspect uncertain matches. Choose **Summary without cue numbers or times** to copy or save just counts and review reasons. All views omit dialogue and filenames.

**상세 예시 보기**로 120ms 공백과 병합 한 건을 확인하세요. 직접 비교하려면 **원본 파일 선택으로 이동**에서 두 파일을 고른 뒤 **선택 파일 분석**을 누르세요. **검토 구간만 보기**로 불확실한 항목을 추려 TXT로 저장할 수 있습니다. **자막 번호와 시각을 뺀 요약**을 선택하면 집계와 검토 사유만 복사하거나 저장할 수 있습니다. 모든 보고서에서 파일명과 대사는 제외됩니다.

**[Try the 30-second shift example](https://editnerdman.github.io/caption-tools/check-en.html?sample=shift#diff) · [30초 이동 예제 열기](https://editnerdman.github.io/caption-tools/check.html?sample=shift#diff)**

Look for a 100 ms later start and a 200 ms earlier end after accounting for the export shift. **Copy sample link** shares only the fictional scenario. 전체 이동을 제외하면 시작은 100ms 늦어지고 종료는 200ms 빨라집니다. **예제 링크 복사**에는 선택한 가상 예제만 포함됩니다.

### Compare issue counts · 검사 건수 비교

[Compare two files in English](https://editnerdman.github.io/caption-tools/check-en.html#compare) · [한국어로 전후 비교](https://editnerdman.github.io/caption-tools/check.html#compare)

Export two UTF-8 SRT files from your editor, including Premiere 2026. Select the original and revision, then choose **Compare**. Files stay in your browser. Copy a summary without filenames, paths, dialogue or timestamps. The counts help you review timing and speed. Listen for sync and check wording separately.

원본과 수정본을 각각 2MB 이하 UTF-8 SRT로 준비하세요. **예시로 바꾸기**를 누르면 기본값인 초당 12자에서 확인 필요 구간이 2개에서 0개로 바뀝니다. 구간 수가 달라지면 누락이나 분할 여부를 확인하세요.

Run the comparison tests with Node.js 24 using `node --test tests/*.test.cjs`.

### Caption Pro · 30초 시연 / 30-second demo

[![하단을 비워 두고 자막을 위로 옮기는 시연 · Watch the caption move above the protected area](https://editnerdman.github.io/caption-tools/caption-cover.png)](https://editnerdman.github.io/caption-tools/#demo)

[▶ 한국어 시연](https://editnerdman.github.io/caption-tools/#demo) · [Watch with English captions](https://editnerdman.github.io/caption-tools/en.html#demo) · [MP4](https://editnerdman.github.io/caption-tools/caption-demo.mp4)

[내 자막 무료로 만들기](https://editnerdman.github.io/caption-tools/trial.html#demo-trial) · [Try Caption Pro free](https://editnerdman.github.io/caption-tools/trial-en.html#demo-trial)

[한국어](#한국어) · [English](#english) · [시연 열기](https://editnerdman.github.io/caption-tools/) · [Interactive demo](https://editnerdman.github.io/caption-tools/en.html) · [GitHub](https://github.com/EditNerdMan)

[무료 SRT 검사기](https://editnerdman.github.io/caption-tools/check.html) · [Premiere CCX & English guide](https://editnerdman.github.io/caption-tools/guide.html#en) · [Caption Check 내려받기](https://github.com/EditNerdMan/premiere-caption-check/releases/latest) · [패널 소스](https://github.com/EditNerdMan/premiere-caption-check/tree/main/panel) · [공개 문의 / Public inquiry](https://github.com/EditNerdMan/caption-tools/issues/new?template=collaboration.md)

문의에 연락처나 방송 원본을 포함하지 마세요. Please keep personal details and client media out of public issues.

## 한국어

- [방송 자막 편집 전후 비교](https://editnerdman.github.io/caption-tools/lab.html)
- [영상 편집자 무료 자료실](https://editnerdman.github.io/caption-tools/kit.html)
- [제작사와 편집팀을 위한 방송 편집 자동화 협업](https://editnerdman.github.io/caption-tools/pilot.html)

- [방송 자막 디자인·배치 시뮬레이터](https://editnerdman.github.io/caption-tools/layout.html)
- [영상 편집 자동화 시간 절감 계산기](https://editnerdman.github.io/caption-tools/savings.html)
- [프리미어 프로 내보내기 후 자막이 안 보일 때](https://editnerdman.github.io/caption-tools/export-captions.html)

- [자막 노출 시간 계산기](https://editnerdman.github.io/caption-tools/duration.html)
- [29.97fps 프레임·타임코드 변환기](https://editnerdman.github.io/caption-tools/timecode.html)
- [SRT 자막 오류 자동 교정기](https://editnerdman.github.io/caption-tools/repair.html)
- [프리미어 프로 자막 자동화 실무 가이드](https://editnerdman.github.io/caption-tools/workflow.html)
- [프리미어 프로 이미지 시퀀스 마지막 프레임 고정](https://editnerdman.github.io/caption-tools/hold.html)
- [방송 자막 자동화 사례 연구 · 352장과 6프레임](https://editnerdman.github.io/caption-tools/case-study.html)

방송 편집자 EditNerdMan입니다. 자막을 고칠 때 다른 시퀀스에 쓰인 같은 이미지까지 바뀌면 어떻게 될까요? 제가 만든 Premiere용 도구는 자막의 문안과 화면 배치를 검토하고, 공유 소스를 보호하며 새 편집 사본을 만듭니다.

### 사례 연구

| 시험 | 확인한 결과 |
|---|---|
| 자막 일괄 제작 | HD 투명 PNG 352장 출력. 모두 비어 있지 않았고 알파 32 이상인 픽셀이 바깥 5% 여백을 침범하지 않았습니다. |
| 호환성 | 합성 프로젝트로 해상도 3종과 프레임 속도 8종을 조합한 패널 자체 검사 24건 통과 |
| 미디어 교체 | 9건 중 공유 항목 3건을 제외하고 시험 사본에 6건 연결. 모든 클립의 시작·종료 프레임 유지 |

### 직접 비교하기

저장소를 내려받고 `index.html`을 브라우저에서 열면 됩니다. 60프레임에서 기존과 조정 후를 전환한 뒤 슬라이더를 움직여 보세요. 가상의 장면에서 6프레임 차이와 강조 문구를 비교할 수 있습니다.

시험 수치는 실제 방송 채택률이나 작업 시간 절감률을 나타내지 않습니다. 공개용 자료에는 시연 코드와 집계 결과만 포함했습니다.

## English

- [Compare caption edits](https://editnerdman.github.io/caption-tools/lab-en.html)
- [Free editor downloads](https://editnerdman.github.io/caption-tools/kit-en.html)
- [Broadcast editing automation for production teams](https://editnerdman.github.io/caption-tools/pilot-en.html)

- [Caption layout simulator](https://editnerdman.github.io/caption-tools/layout-en.html)
- [Editing time savings calculator](https://editnerdman.github.io/caption-tools/savings-en.html)
- [Missing captions after export in Premiere Pro](https://editnerdman.github.io/caption-tools/export-captions-en.html)

- [Caption duration calculator](https://editnerdman.github.io/caption-tools/duration-en.html)
- [29.97 fps frame and timecode converter](https://editnerdman.github.io/caption-tools/timecode-en.html)
- [SRT subtitle repair tool](https://editnerdman.github.io/caption-tools/repair-en.html)
- [Premiere Pro caption automation workflow](https://editnerdman.github.io/caption-tools/workflow-en.html)
- [Hold the last frame of an image sequence in Premiere Pro](https://editnerdman.github.io/caption-tools/hold-en.html)
- [Broadcast caption automation case study](https://editnerdman.github.io/caption-tools/case-study-en.html)

I'm EditNerdMan, a broadcast editor building Premiere tools. Replacing a caption can change every sequence that shares its source. My workflow identifies those dependencies, keeps the original project intact and lets editors compare a revised copy.

| Test | Result |
|---|---|
| Batch graphics | All 352 HD transparent PNG drafts contained visible pixels. Pixels with alpha ≥ 32 stayed inside the 5% inset. |
| Compatibility | 24 panel self-tests passed using synthetic projects at three resolutions and eight frame rates. |
| Media replacement | Six stills were relinked in a test copy. Three shared sources were protected. Clip boundaries stayed unchanged. |

Download this repository and open `index.html` in a browser. Select **English** and compare both versions at frame 60. The fictional scene demonstrates a six-frame hold and an emphasis change.

These are engineering checks. Broadcast adoption and editing time savings have not been measured. Only the demonstration and aggregate results are included here.

[자막 사고를 잡는 과정은 유튜브 EditNerdMan에 있습니다. / Caption fixes on YouTube: EditNerdMan](https://www.youtube.com/@EditNerdMan)
