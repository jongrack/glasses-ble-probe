# glasses-ble-probe
Genimiro 스마트 안경 BLE 통신 조사용 웹 도구 (Web Bluetooth)

주소: https://jongrack.github.io/glasses-ble-probe/

## 사용법
1. 안드로이드 폰의 **Chrome**에서 위 주소를 엽니다. 블루투스·위치(근처 기기) 권한을 켭니다.
2. **Genimiro 앱을 강제 중지**합니다 (설정 → 애플리케이션 → Genimiro → 강제 중지). 안경은 BLE 연결을 하나만 받습니다.
3. 화면의 1~4단계를 차례로 누릅니다: 안경 찾기 → 항목 목록 → 값 읽기 → 신호 구독 후 동작 버튼을 누르고 안경 조작.
4. 맨 아래 **결과 복사**(안 되면 **파일로 저장**)로 JSON을 봇에게 전달합니다.

2단계 결과 위에 **판별 결과**(어느 통신 경로인지)가 한 줄로 나오고, 4단계 신호 로그에는 알려진 프레임(AA 66 / AC 55 / Jieli RCSP FE DC BA … EF 등)을 해석한 내용이 hex 옆에 붙습니다.

5단계(명령 보내기)는 안경 설정을 바꿀 수 있으니 뜻을 아는 명령만 보내세요. 자동 전송은 없고 보낼 때마다 확인창이 뜹니다.

- 4단계의 **안전 초기화** 버튼은 DanHai(AA12)와 CommandSdk(DF11)에서 조회 명령을 보냅니다. DanHai는 AA14와 AA15를 순서대로 구독하고 약 200ms 간격으로 `0x48 → 0x95 → 0x45 → 0x64`를 보냅니다.
- Jieli RCSP(AE00/AE01)와 Dialog SUOTA(FEF5)는 펌웨어 업데이트(OTA) 전용이라 **쓰기를 막아 두었습니다**(목록에 ⛔로 표시).
- DanHai의 **배터리 단독 시험**은 AA14를 구독하고 배터리 조회를 한 번 보내 충전량을 표시합니다. 표준 배터리(0x2A19) 값은 비어 있을 수 있습니다.
- DanHai 쓰기(AA13)는 응답 있는 쓰기로 한 번에 하나씩 보냅니다. 쓰기 완료 후 최소 50ms를 기다리며, 로그에는 제출, ATT 쓰기 완료, 알림 수신 시각이 따로 기록됩니다. 쓰기 응답이 3초 안에 오지 않으면 큐가 멈추고 **다시 연결**해야 합니다.
- 안경 마이크 음성 스트림(DanHai cmd 0x46, 16kHz Opus)은 신호 로그에 시작·끝 요약만 남기고, **안경 소리 듣기 / 소리 WAV 저장** 버튼으로 확인합니다(Chrome WebCodecs). 소리는 결과 JSON에 넣지 않습니다.
- **스트림 중지(0x56)** 버튼은 주의 명령입니다(확인창 한 번).

## 파일
- `index.html`, `app.js`, `style.css` — 빌드 없는 정적 페이지
- `presets.json` — 5단계에 버튼으로 보일 명령 목록. 2단계에서 판별된 경로(`path`)와 맞는 것만 켜집니다. `level`이 `caution`이면 빨간 경고와 확인창 두 번. 형식:
  ```json
  { "version": 4, "presets": [
    { "name": "예시", "path": "f03", "level": "safe", "service": "0000df11-…", "characteristic": "0000df12-…", "hex": "AA 66 0D 01 00 00", "withResponse": false, "note": "설명" }
  ] }
  ```
- 찾는 서비스 UUID 기본 목록은 `app.js`의 `DEFAULT_SERVICES`. 화면의 "추가 UUID" 칸으로도 넣을 수 있습니다(폰에 저장됨).

DanHai 프레임과 쓰기 흐름 시험은 `node --test tests/danhai.test.cjs`로 실행합니다.

## 알려진 한계
- Web Bluetooth는 요청 목록(optionalServices)에 넣은 서비스만 보입니다. 안경 전용 서비스 UUID가 목록에 없으면 2단계에 안 나옵니다.
- HID(0x1812) 등 크롬 차단 목록의 서비스·항목은 볼 수 없습니다.
- 광고 데이터(watchAdvertisements)는 크롬 실험 기능이라 대부분 "미지원"으로 기록됩니다.
- 클래식 블루투스(오디오·SPP)는 다루지 못합니다.
