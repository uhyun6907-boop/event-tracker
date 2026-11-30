(function (root) {
  "use strict";

  const api = {
    sourceNote: "phone-reward-tracker seedLine1/seedLine2 (8a810fc) + migrateV4 + migrateV5 (bf23040), event-tracker-sync/phone-lines-from-app-v5.json 그대로",
    source: {
      "version": 5,
      "lines": [
        {
          "id": "line-1",
          "number": "***REMOVED-B***",
          "carrier": "우리WON모바일",
          "openMonth": "2026-11",
          "openNote": "친구추천",
          "plan": "우리WON LTE 500MB/50분",
          "fee": 2100,
          "feeDiscount": 1000,
          "memo": "",
          "cautions": [
            "마케팅·SMS 동의 및 우리WON멤버스 유지",
            "요금제 변경·정지·번호이동 금지",
            "번호이동은 2027년 7월 1일 이후 (6번째 꿀머니 확인 뒤)"
          ],
          "groups": [
            {
              "id": "g-membership",
              "name": "멤버십 쿠폰",
              "summary": "월 5,000원 × 8회 (2026.11 ~ 2027.06)",
              "desc": "매월 1일 홈페이지 > 혜택 > 멤버십에서 받아 Npay로 등록 (2027년 7월 번호이동 예정 → 8회)",
              "uncertain": false,
              "cash": false,
              "excludable": false,
              "excluded": false
            },
            {
              "id": "g-npay",
              "name": "Npay 웰컴",
              "summary": "50,000원 · 2027년 3월",
              "desc": "Npay 웰컴 혜택 50,000원 (2027년 3월 지급 예정)",
              "uncertain": false,
              "cash": false,
              "excludable": false,
              "excluded": false
            },
            {
              "id": "g-honey",
              "name": "꿀머니",
              "summary": "월 10,000원 × 6회 (2027.01 ~ 06 월말)",
              "desc": "응모 완료(고객센터 확인) — 2027년 1월부터 6회 월말 입금. 입금되면 현금전환까지 체크하세요.",
              "uncertain": false,
              "cash": true,
              "excludable": false,
              "excluded": false
            }
          ],
          "items": [
            {
              "id": "q7cbkfeafyz",
              "groupId": "g-membership",
              "name": "멤버십 쿠폰 1/8",
              "amount": 5000,
              "month": "2026-11",
              "when": "매월 1일",
              "received": false
            },
            {
              "id": "k98qzoqafyz",
              "groupId": "g-membership",
              "name": "멤버십 쿠폰 2/8",
              "amount": 5000,
              "month": "2026-12",
              "when": "매월 1일",
              "received": false
            },
            {
              "id": "jv9cugqafyz",
              "groupId": "g-membership",
              "name": "멤버십 쿠폰 3/8",
              "amount": 5000,
              "month": "2027-01",
              "when": "매월 1일",
              "received": false
            },
            {
              "id": "1pps84wafyz",
              "groupId": "g-membership",
              "name": "멤버십 쿠폰 4/8",
              "amount": 5000,
              "month": "2027-02",
              "when": "매월 1일",
              "received": false
            },
            {
              "id": "bvhofx7afyz",
              "groupId": "g-membership",
              "name": "멤버십 쿠폰 5/8",
              "amount": 5000,
              "month": "2027-03",
              "when": "매월 1일",
              "received": false
            },
            {
              "id": "zsqopx7afyz",
              "groupId": "g-membership",
              "name": "멤버십 쿠폰 6/8",
              "amount": 5000,
              "month": "2027-04",
              "when": "매월 1일",
              "received": false
            },
            {
              "id": "76k89msafyz",
              "groupId": "g-membership",
              "name": "멤버십 쿠폰 7/8",
              "amount": 5000,
              "month": "2027-05",
              "when": "매월 1일",
              "received": false
            },
            {
              "id": "580csu8afyz",
              "groupId": "g-membership",
              "name": "멤버십 쿠폰 8/8",
              "amount": 5000,
              "month": "2027-06",
              "when": "매월 1일",
              "received": false
            },
            {
              "id": "acztai7afyz",
              "groupId": "g-npay",
              "name": "Npay 웰컴",
              "amount": 50000,
              "month": "2027-03",
              "when": "2027년 3월",
              "received": false
            },
            {
              "id": "i93jhg6afyz",
              "groupId": "g-honey",
              "name": "꿀머니 1회차",
              "amount": 10000,
              "month": "2027-01",
              "when": "월 말",
              "received": false,
              "cashed": false
            },
            {
              "id": "d9s03juafyz",
              "groupId": "g-honey",
              "name": "꿀머니 2회차",
              "amount": 10000,
              "month": "2027-02",
              "when": "월 말",
              "received": false,
              "cashed": false
            },
            {
              "id": "fduhposafyz",
              "groupId": "g-honey",
              "name": "꿀머니 3회차",
              "amount": 10000,
              "month": "2027-03",
              "when": "월 말",
              "received": false,
              "cashed": false
            },
            {
              "id": "zofrgl5afyz",
              "groupId": "g-honey",
              "name": "꿀머니 4회차",
              "amount": 10000,
              "month": "2027-04",
              "when": "월 말",
              "received": false,
              "cashed": false
            },
            {
              "id": "44mlkaxafyz",
              "groupId": "g-honey",
              "name": "꿀머니 5회차",
              "amount": 10000,
              "month": "2027-05",
              "when": "월 말",
              "received": false,
              "cashed": false
            },
            {
              "id": "8g3i2w1afyz",
              "groupId": "g-honey",
              "name": "꿀머니 6회차",
              "amount": 10000,
              "month": "2027-06",
              "when": "월 말",
              "received": false,
              "cashed": false
            }
          ]
        },
        {
          "id": "line-2-shake",
          "number": "***REMOVED-A***",
          "carrier": "쉐이크모바일 (KT망)",
          "openMonth": "2026-11",
          "openNote": "블프 전야제 이벤트 (체감가 0원)",
          "plan": "쉐이크딜 LTE 100GB+_Npay 5,000원 (120GB+5Mbps 무제한)",
          "fee": 0,
          "feeDiscount": 0,
          "memo": "정가 47,300원. 실제 청구 요금은 개통 후 편집에서 입력. 팝테일 월 1,000원 할인(24개월): 개통 1일 후 코드 문자 → 개통 익익월 말일까지 팝테일 앱에서 등록. 데이터쿠폰 20GB: M+3·M+6·M+9개월차 10일 이내. SOLO 결합 시 월 20GB.",
          "cautions": [
            "최소 유지 6개월 15일 → 2027.06.05까지 유지 (요금제 변경·정지·해지·명의변경 금지)",
            "번호이동 목표 기간: 2027.06.06 ~ 2027.06.20 (2027.06.06부터 번호이동 가능)",
            "2027.06.21(개통 7개월) 쉐이크딜 할인 종료 → 정상가 47,300원 청구 가능 · 반드시 그 전에 번호이동",
            "바로유심 상품권 2차(2027.06 월말)는 6월 중순 번호이동으로 포기 예정 — 합계에서 제외",
            "쿠폰 MMS 받으면 30일 안에 등록 (미등록 시 소멸, 재발급 불가)",
            "팝테일 프로모션 코드는 개통 익익월 말일(2027.01.31)까지 등록"
          ],
          "groups": [
            {
              "id": "g-shake-npay",
              "name": "Npay 매월 5,000P",
              "summary": "월 5,000원 × 7회 (2026.12 ~ 2027.06)",
              "desc": "요금제 가입일부터 30일 사용 후 31일차에 MMS 발송, 이후 30일마다 1회 (평생). 수신 후 30일 안에 네이버 앱/웹에서 등록해야 함 — 미등록 시 소멸.",
              "uncertain": false,
              "cash": false,
              "excludable": false,
              "excluded": false
            },
            {
              "id": "g-shake-open",
              "name": "바로유심 상품권",
              "summary": "10,000원 · 2027.03 월말",
              "desc": "KT바로배송/바로유심으로 2026.11.30까지 개통 시 — 개통 M+4개월차 월말 MMS. 3대 마트 또는 네이버페이 상품권, 수신 후 30일 안에 등록. (2차는 6월 중순 번호이동으로 포기 예정)",
              "uncertain": true,
              "cash": false,
              "excludable": true,
              "excluded": false
            },
            {
              "id": "g-shake-open-2",
              "name": "바로유심 상품권 2차",
              "summary": "10,000원 · 2027.06 월말 — 포기 예정",
              "desc": "개통 M+7개월차(2027.06 월말) MMS로 지급 예정이었지만, 2027.06.21 정상가 전환 전에 번호이동(2027.06.06 ~ 06.20)하므로 받지 못함.",
              "uncertain": true,
              "cash": false,
              "excludable": true,
              "excluded": true,
              "excludedLabel": "포기 예정"
            }
          ],
          "items": [
            {
              "id": "qeizxmlafyz",
              "groupId": "g-shake-npay",
              "name": "Npay 5,000P 1/7",
              "amount": 5000,
              "month": "2026-12",
              "when": "개통 31일차부터 30일마다 (MMS)",
              "received": false
            },
            {
              "id": "gcqc5m6afyz",
              "groupId": "g-shake-npay",
              "name": "Npay 5,000P 2/7",
              "amount": 5000,
              "month": "2027-01",
              "when": "개통 31일차부터 30일마다 (MMS)",
              "received": false
            },
            {
              "id": "beh2ix9afyz",
              "groupId": "g-shake-npay",
              "name": "Npay 5,000P 3/7",
              "amount": 5000,
              "month": "2027-02",
              "when": "개통 31일차부터 30일마다 (MMS)",
              "received": false
            },
            {
              "id": "dilkxhsafyz",
              "groupId": "g-shake-npay",
              "name": "Npay 5,000P 4/7",
              "amount": 5000,
              "month": "2027-03",
              "when": "개통 31일차부터 30일마다 (MMS)",
              "received": false
            },
            {
              "id": "m04tmbsafyz",
              "groupId": "g-shake-npay",
              "name": "Npay 5,000P 5/7",
              "amount": 5000,
              "month": "2027-04",
              "when": "개통 31일차부터 30일마다 (MMS)",
              "received": false
            },
            {
              "id": "0gxpk0bafyz",
              "groupId": "g-shake-npay",
              "name": "Npay 5,000P 6/7",
              "amount": 5000,
              "month": "2027-05",
              "when": "개통 31일차부터 30일마다 (MMS)",
              "received": false
            },
            {
              "id": "d1t3a98afyz",
              "groupId": "g-shake-npay",
              "name": "Npay 5,000P 7/7",
              "amount": 5000,
              "month": "2027-06",
              "when": "개통 31일차부터 30일마다 (MMS)",
              "received": false
            },
            {
              "id": "2xfvl24afyz",
              "groupId": "g-shake-open",
              "name": "바로유심 상품권 1차",
              "amount": 10000,
              "month": "2027-03",
              "when": "개통 M+4개월차 월말",
              "received": false
            },
            {
              "id": "k8hv7x2afyz",
              "groupId": "g-shake-open-2",
              "name": "바로유심 상품권 2차",
              "amount": 10000,
              "month": "2027-06",
              "when": "개통 M+7개월차 월말",
              "received": false
            }
          ],
          "openDate": "2026-11-21",
          "eventEnd": "2027-06-20",
          "eventEndNote": "번호이동 마감 · 06.21 정상가 전환 전"
        }
      ]
    },
    corrections: [
      {
        "line": "line-1",
        "fill": {
          "openDate": "2026-11-12"
        },
        "reason": "사용자 정정 2026-11-30: 2026-11-30 기준 총 이용기간 19일(개통일 = 1일째)로 역산한 개통일"
      },
      {
        "line": "line-1",
        "replaceCaution": "번호이동은 2027년 7월 1일 이후 (6번째 꿀머니 확인 뒤)",
        "with": "번호이동 계획: 2027년 6월 말 마지막(6번째) 꿀머니 입금 확인 뒤",
        "reason": "사용자 정정 2026-11-30: 요금 규칙이 아니라 번호이동 계획 (우리WON은 7개월 정상가 전환 회선이 아님)"
      },
      {
        "line": "line-1",
        "addCaution": "가입월 포함 2개월 할인 후, 동일명의 추가회선이 없으면 3개월차부터 월 2,100원",
        "reason": "사용자 정정 2026-11-30: 요금 조건"
      },
      {
        "line": "line-1",
        "addCaution": "꿀머니 6회 2027.01~06 월말, 지급일에 회선 유지 필요",
        "reason": "사용자 정정 2026-11-30: 꿀머니 지급 조건"
      },
      {
        "line": "line-1",
        "addCaution": "이벤트 페이지 대상 요금제 9종에 우리WON LTE 500MB/50분이 없음. 1월 말 꿀머니가 실제로 들어오는지 확인.",
        "reason": "phone-lines-extras-from-bot.md (2026-11-30)"
      },
      {
        "line": "line-1",
        "addCaution": "Npay 웰컴: 이벤트 페이지상 2027.03.18까지",
        "reason": "phone-lines-extras-from-bot.md (2026-11-30)"
      },
      {
        "line": "line-1",
        "group": "g-membership",
        "replaceDesc": "매월 1일 홈페이지 > 혜택 > 멤버십에서 받아 Npay로 등록 (2027년 7월 번호이동 예정 → 8회)",
        "with": "매월 1일 홈페이지 > 혜택 > 멤버십에서 받아 Npay로 등록 (2027년 6월 말 마지막 꿀머니 확인 뒤 번호이동 예정 → 8회)",
        "reason": "사용자 정정 2026-11-30: 번호이동 계획은 2027년 6월 말 마지막 꿀머니 확인 뒤 (멤버십 쿠폰 8회 2026.11~2027.06 그대로)"
      },
      {
        "line": "line-2-shake",
        "fill": {
          "cliffMonths": 7
        },
        "reason": "사용자 정정 2026-11-30: 개통 7개월째(2027.06.21) 쉐이크딜 할인 종료 → 정상가, 그 전에 번호이동"
      },
      {
        "line": "line-2-shake",
        "addCaution": "번호이동 시기에 따라 Npay 7회차를 못 받을 수 있음. 일단 합계에 포함.",
        "reason": "phone-lines-extras-from-bot.md (2026-11-30)"
      }
    ],
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PhoneDefaults = api;
})(typeof self !== "undefined" ? self : globalThis);
