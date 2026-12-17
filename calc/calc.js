/* 루나의 돈되는 생활꿀팁 · 부동산 취득세·중개보수 계산 코어
 * 기준: 2026년 12월 현행 법령
 *  - 취득세율: 지방세법 제11조제1항제8호(1~3% 구간), 제13조의2(다주택 중과)
 *  - 지방교육세: 지방세법 제151조제1항제1호(일반 10%, 중과 0.4% 고정)
 *  - 농어촌특별세: 농어촌특별세법 제5조(85㎡ 초과, 일반 0.2%·8% 중과 0.6%·12% 중과 1.0%)
 *  - 생애최초 감면: 지방세특례제한법 제36조의3(12억 이하, 200만/300만원, 2028-12-31까지)
 *  - 중개보수: 공인중개사법 시행규칙 [별표1] 주택 중개보수 상한요율(2021.10.19 시행)
 * 참고용 계산이며 법적 효력이 없습니다.
 */
(function (root) {
  'use strict';

  var EOK = 100000000;

  /* ---------- 취득세 ---------- */

  // 1~3% 기본세율 (6억 이하 1%, 6억 초과~9억 이하 비례, 9억 초과 3%)
  function basicRate(price) {
    if (price <= 6 * EOK) return 0.01;
    if (price <= 9 * EOK) {
      // 세율(%) = 취득가액(억원) × 2/3 − 3, 소수점 넷째 자리까지(다섯째 자리 반올림)
      var pct = Math.round((price / EOK * 2 / 3 - 3) * 10000) / 10000;
      return pct / 100;
    }
    return 0.03;
  }

  /**
   * @param {Object} o
   * @param {number} o.price   취득가액(매매가, 원)
   * @param {number} o.houses  취득 후 주택 수(1,2,3,4 이상)
   * @param {boolean} o.adjusted 조정대상지역 여부
   * @param {boolean} o.over85 전용면적 85㎡ 초과 여부
   * @param {boolean} o.firstTime 생애최초 감면 대상(본인·배우자 무주택)
   * @param {boolean} o.smallFirst 생애최초 300만원 한도 대상(소형주택·인구감소지역)
   * @param {boolean} o.transient2 일시적 2주택(3년 내 종전주택 처분)
   */
  function acquisitionTax(o) {
    var price = Math.max(0, Math.floor(o.price || 0));
    var houses = o.houses || 1;
    var adjusted = !!o.adjusted;
    var over85 = !!o.over85;
    var firstTime = !!o.firstTime;
    var smallFirst = !!o.smallFirst;
    var transient2 = !!o.transient2;

    var rate, kind; // kind: 'basic' | 'heavy8' | 'heavy12'
    if (firstTime) {
      // 생애최초 감면 시 지방세법 제13조의2(중과) 세율을 적용하지 않는다
      rate = basicRate(price);
      kind = 'basic';
    } else if (houses >= 4) {
      rate = 0.12; kind = 'heavy12';
    } else if (houses === 3) {
      if (adjusted) { rate = 0.12; kind = 'heavy12'; }
      else { rate = 0.08; kind = 'heavy8'; }
    } else if (houses === 2) {
      if (adjusted && !transient2) { rate = 0.08; kind = 'heavy8'; }
      else { rate = basicRate(price); kind = 'basic'; }
    } else {
      rate = basicRate(price); kind = 'basic';
    }

    var acq = Math.floor(price * rate);

    var edu;
    if (kind === 'basic') edu = Math.floor(acq * 0.1);      // 취득세율의 1/10
    else edu = Math.floor(price * 0.004);                    // (4% − 중과기준세율 2%) × 20%

    var rural = 0;
    if (over85) {
      var ruralRate = kind === 'heavy12' ? 0.01 : (kind === 'heavy8' ? 0.006 : 0.002);
      rural = Math.floor(price * ruralRate);
    }

    var discount = 0;
    if (firstTime && price <= 12 * EOK) {
      var limit = smallFirst ? 3000000 : 2000000;
      discount = Math.min(acq, limit);
    }
    var acqAfter = acq - discount;
    var total = acqAfter + edu + rural;

    return {
      price: price,
      houses: houses,
      adjusted: adjusted,
      over85: over85,
      firstTime: firstTime,
      smallFirst: smallFirst,
      transient2: transient2,
      rate: rate,
      kind: kind,
      heavy: kind !== 'basic',
      acquisition: acq,
      discount: discount,
      acquisitionAfterDiscount: acqAfter,
      education: edu,
      rural: rural,
      total: total,
      effectiveRate: price > 0 ? total / price : 0
    };
  }

  /* ---------- 중개보수 ---------- */

  var SALE_TABLE = [
    { from: 0,        to: 50000000,   rate: 0.006, cap: 250000 },
    { from: 50000000, to: 200000000,  rate: 0.005, cap: 800000 },
    { from: 200000000, to: 900000000, rate: 0.004, cap: 0 },
    { from: 900000000, to: 1200000000, rate: 0.005, cap: 0 },
    { from: 1200000000, to: 1500000000, rate: 0.006, cap: 0 },
    { from: 1500000000, to: Infinity, rate: 0.007, cap: 0 }
  ];
  var RENT_TABLE = [
    { from: 0,        to: 50000000,   rate: 0.005, cap: 200000 },
    { from: 50000000, to: 100000000,  rate: 0.004, cap: 300000 },
    { from: 100000000, to: 600000000, rate: 0.003, cap: 0 },
    { from: 600000000, to: 1200000000, rate: 0.004, cap: 0 },
    { from: 1200000000, to: 1500000000, rate: 0.005, cap: 0 },
    { from: 1500000000, to: Infinity, rate: 0.006, cap: 0 }
  ];

  function lookup(table, amount) {
    for (var i = 0; i < table.length; i++) {
      if (amount >= table[i].from && amount < table[i].to) return { row: table[i], index: i };
    }
    return { row: table[table.length - 1], index: table.length - 1 };
  }

  /**
   * @param {Object} o
   * @param {'sale'|'jeonse'|'monthly'} o.kind
   * @param {number} o.amount    매매가 또는 전세보증금(원)
   * @param {number} o.deposit   월세 보증금(원)
   * @param {number} o.monthly   월세(원)
   */
  function brokerage(o) {
    var kind = o.kind || 'sale';
    var trading, formula;
    if (kind === 'monthly') {
      var deposit = Math.max(0, Math.floor(o.deposit || 0));
      var monthly = Math.max(0, Math.floor(o.monthly || 0));
      trading = deposit + monthly * 100;
      if (trading < 50000000) {
        trading = deposit + monthly * 70;
        formula = '보증금 + (월세 × 70)  ※ 보증금+(월세×100)이 5천만원 미만이라 재산정';
      } else {
        formula = '보증금 + (월세 × 100)';
      }
    } else {
      trading = Math.max(0, Math.floor(o.amount || 0));
      formula = kind === 'jeonse' ? '전세보증금' : '매매가격';
    }

    var table = kind === 'sale' ? SALE_TABLE : RENT_TABLE;
    var found = lookup(table, trading);
    var row = found.row;
    var raw = Math.floor(trading * row.rate);
    var fee = row.cap > 0 ? Math.min(raw, row.cap) : raw;
    var capped = row.cap > 0 && raw > row.cap;
    var vat = Math.floor(fee * 0.1);

    return {
      kind: kind,
      trading: trading,
      formula: formula,
      rate: row.rate,
      cap: row.cap,
      rawFee: raw,
      capped: capped,
      fee: fee,
      vat: vat,
      totalWithVat: fee + vat,
      band: bandLabel(row),
      rowIndex: found.index
    };
  }

  function amountLabel(v) {
    if (v >= EOK) {
      var e = v / EOK;
      return (e % 1 === 0 ? e : e.toFixed(1)) + '억원';
    }
    if (v === 50000000) return '5천만원';
    return (v / 10000).toLocaleString('ko-KR') + '만원';
  }

  function bandLabel(row) {
    if (row.from === 0) return amountLabel(row.to) + ' 미만';
    if (row.to === Infinity) return amountLabel(row.from) + ' 이상';
    return amountLabel(row.from) + ' 이상 ~ ' + amountLabel(row.to) + ' 미만';
  }

  var api = {
    EOK: EOK,
    basicRate: basicRate,
    acquisitionTax: acquisitionTax,
    brokerage: brokerage,
    SALE_TABLE: SALE_TABLE,
    RENT_TABLE: RENT_TABLE
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LunaCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
