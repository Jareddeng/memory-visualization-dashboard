import assert from "node:assert/strict";
import test from "node:test";
import XLSX from "xlsx";
import { liquidityGroups } from "../src/us-liquidity-config.mjs";
import { fetchSrfRates, indicatorRows, issuanceYearOverYear, loadUsLiquidityData, parseSrfOperations } from "./us-liquidity-data.mjs";

test("independent Excel blocks use their own date column, including 1904 dates", () => {
  const rows = [["开始日期", 45000, null, "开始日期", 45001], ["Date", "ONE", null, "Date", "TWO"], [45000, 7, null, 45001, 8]];
  assert.deepEqual([...indicatorRows(rows, "TWO")], [["2023-03-16", 8]]);
  assert.deepEqual([...indicatorRows([["Date", "ONE"], [0, -3], [1, 0], [2, "#VALUE!"], [3, ""]], "ONE", true)], [["1904-01-01", -3], ["1904-01-02", 0]]);
});

test("monthly YoY matches the same calendar month, handles leap days, and rejects missing/zero bases", () => {
  const result = issuanceYearOverYear(new Map([
    ["2024-01-31", 100], ["2024-02-29", 200], ["2024-03-31", 0],
    ["2025-01-31", 120], ["2025-02-28", 180], ["2025-03-31", 10], ["2025-04-30", 20], ["2025-05-31", 0],
  ]));
  assert.deepEqual([...result.monthly.keys()], ["2025-01-01", "2025-02-01", "2025-03-01", "2025-04-01", "2025-05-01"]);
  assert.ok(Math.abs(result.growth.get("2025-01-01") - 20) < 1e-9);
  assert.ok(Math.abs(result.growth.get("2025-02-01") + 10) < 1e-9);
  assert.equal(result.growth.has("2025-03-01"), false);
  assert.equal(result.growth.has("2025-04-01"), false);
});

const operation = (date, detail, rest = {}) => ({ operationDate: date, operationType: "Repo", auctionStatus: "Results", term: "Overnight", closeTime: "13:45", details: [{ securityType: "Treasury", ...detail }], ...rest });

test("SRF uses official offering/minimum bid rate, not transaction-weighted or reverse-repo rates", () => {
  const points = parseSrfOperations({ repo: { operations: [
    operation("2025-01-02", { minimumBidRate: 4.5, percentWeightedAverageRate: 4.6 }),
    operation("2026-11-30", { percentOfferingRate: 4 }),
    operation("2026-11-30", { percentOfferingRate: 4.1 }, { closeTime: "08:30" }),
    operation("2026-11-29", { percentOfferingRate: 3.75 }, { operationType: "Reverse Repo" }),
    operation("2026-11-28", { percentOfferingRate: 9 }, { term: "Term" }),
  ] } });
  assert.deepEqual(points, [{ date: "2025-01-02", value: 4.5 }, { date: "2026-11-30", value: 4 }]);
});

test("SRF fetch timeout/invalid responses retain cached official dates without extrapolating", async () => {
  const previous = { points: [{ date: "2025-01-02", value: 4.5 }], fetchedAt: "2025-01-03T00:00:00Z" };
  const result = await fetchSrfRates(previous, async () => { throw new Error("offline"); });
  assert.deepEqual(result.points, previous.points);
  assert.equal(result.fetchedAt, previous.fetchedAt);
  assert.ok(result.warning.includes("offline"));
  const fresh = await fetchSrfRates(previous, async () => ({ ok: true, json: async () => ({ repo: { operations: [operation("2025-01-02", { minimumBidRate: 4.4 })] } }) }));
  assert.equal(fresh.points[0].value, 4.4);
  assert.equal(fresh.warning, undefined);
});

function fixture() {
  const w = XLSX.utils.book_new();
  const date = (s) => (Date.parse(s + "T00:00:00Z") - Date.parse("1899-12-30T00:00:00Z")) / 86400000;
  const dates = ["2025-01-02", "2025-01-03"].map(date);
  const onshore = [
    ["Date", "M0341926", "G0001699", "G1168933", "N9689792", null, "Date", "G1168801", "M0341926", null, "Date", "G1168932", null, "Date", "G1100080", null, "Date", "G0005605", "G1109154"],
    [dates[0], 4.4, 4.33, 4.25, 4.4, null, dates[0], 4.56, 4.4, null, dates[0], 239.858, null, dates[0], 721892, null, dates[0], 3000000, 25000000],
    [dates[1], 4.3, 4.33, 4.25, 4.4, null, dates[1], 4.3, 4.3, null, dates[1], 0, null, dates[1], 700000, null, dates[1], 2900000, 0],
  ];
  XLSX.utils.book_append_sheet(w, XLSX.utils.aoa_to_sheet(onshore), "流动性-在岸");
  XLSX.utils.book_append_sheet(w, XLSX.utils.aoa_to_sheet([["日期", "欧元基差（原值）", "日元基差（原值）"], [dates[0], -2, -25], [dates[1], 0, -20]]), "流动性-离岸");
  XLSX.utils.book_append_sheet(w, XLSX.utils.aoa_to_sheet([
    ["Date", "G1139855", "G1139859", null, "Date", "G1139856", "G1139857", "G1139858", null, "Date", "G1132564", "G1132565"],
    [dates[0], 0.83, 2.88, null, dates[0], 1.83, 2.9, 7.39, null, date("2024-01-31"), 100, 20],
    [dates[1], 0.9, null, null, dates[1], 2, 3, 8, null, date("2025-01-31"), 120, 10],
  ]), "流动性-企业债");
  return w;
}

test("all ten charts: units, zero/negative values, reserve ratio, common dates, and four issuance lines", () => {
  const w = fixture();
  const data = loadUsLiquidityData(w, { points: [{ date: "2025-01-02", value: 4.5 }, { date: "2025-01-03", value: 4.5 }] });
  assert.equal(Object.keys(data.charts).length, 10);
  assert.deepEqual(liquidityGroups.map((group) => group.charts.length), [5, 2, 3]);
  assert.deepEqual(data.charts.corridor.points[0].values, [4.4, 4.33, 4.25, 4.4, 4.5]);
  assert.ok(Math.abs(data.charts["repo-tail"].points[0].values[0] - 16) < 1e-9);
  assert.equal(data.charts["repo-tail"].points[1].values[0], 0);
  assert.equal(data.charts["rrp-balance"].points[1].values[0], 0);
  assert.equal(data.charts.tga.points[0].values[0], 721.892);
  assert.deepEqual(data.charts.reserves.points[0].values, [3000, 12]);
  assert.equal(data.charts.reserves.points.length, 1);
  assert.equal(data.charts["eur-basis"].points[0].values[0], -2);
  assert.equal(data.charts["eur-basis"].points[1].values[0], 0);
  assert.equal(data.charts["credit-spreads"].points.length, 1);
  assert.deepEqual(data.charts["credit-spreads"].points[0].values, [83, 288]);
  assert.equal(data.charts.issuance.points[0].date, "2025-01-01");
  const values = data.charts.issuance.points[0].values;
  assert.deepEqual(values.slice(0, 2), [120, 10]);
  assert.ok(Math.abs(values[2] - 20) < 1e-9);
  assert.equal(values[3], -50);
});

test("reserve chart only displays the ratio while retaining the balance as source data", () => {
  const chart = liquidityGroups.flatMap(({ charts }) => charts).find(({ id }) => id === "reserves");
  assert.equal(chart.unit, "%");
  assert.equal(chart.rightUnit, undefined);
  assert.deepEqual(chart.series.filter(({ hidden }) => !hidden).map(({ key, axis }) => [key, axis ?? 0]), [["reserve-ratio", 0]]);
  assert.deepEqual(loadUsLiquidityData(fixture()).charts.reserves.points[0].values, [3000, 12]);
});

test("Excel error cells are not numeric rates; missing SRF remains missing, not a fabricated upper bound", () => {
  const w = fixture();
  w.Sheets["流动性-离岸"].B2 = { t: "e", v: 7 };
  const data = loadUsLiquidityData(w);
  assert.deepEqual(data.charts.corridor.missingSeries, ["SRF"]);
  assert.equal(data.charts.corridor.points[0].values[4], null);
  assert.equal(data.charts["eur-basis"].points.length, 1);
});

test("legacy workbooks remain supported, but partial liquidity sheets fail loudly", () => {
  assert.equal(loadUsLiquidityData({ SheetNames: [], Sheets: {} }), undefined);
  const w = fixture();
  delete w.Sheets["流动性-离岸"];
  assert.throws(() => loadUsLiquidityData(w), /Missing liquidity worksheet/);
});
