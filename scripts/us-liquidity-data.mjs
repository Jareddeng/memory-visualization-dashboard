import XLSX from "xlsx";
import { liquidityGroups } from "../src/us-liquidity-config.mjs";

export const srfSource = "https://markets.newyorkfed.org/api/rp/results/search.json";

function number(value) {
  if (typeof value === "string" && value.trim()) value = Number(value.replace(/,/g, ""));
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function dateKey(value, date1904) {
  if (typeof value === "number") {
    const d = XLSX.SSF.parse_date_code(value, { date1904 });
    if (d) return `${String(d.y).padStart(4, "0")}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return null;
}

function rowsFor(workbook, name) {
  const sheet = workbook.Sheets[name];
  if (!sheet) throw new Error(`Missing liquidity worksheet: ${name}`);
  // Spreadsheet errors are missing observations, never numeric error codes.
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });
  for (const [address, cell] of Object.entries(sheet)) {
    if (cell?.t === "e") {
      const { r, c } = XLSX.utils.decode_cell(address);
      if (rows[r]) rows[r][c] = null;
    }
  }
  return rows;
}

export function indicatorRows(rows, id, date1904 = false, occurrence = 0) {
  const matches = [];
  rows.slice(0, 10).forEach((row, r) => row.forEach((value, c) => { if (value === id) matches.push({ r, c }); }));
  const header = matches[occurrence];
  if (!header) throw new Error(`Missing liquidity indicator: ${id}`);
  let dateColumn = -1;
  let dateHeader = -1;
  rows.slice(0, 10).forEach((row, r) => row.forEach((value, c) => {
    if (value === "Date" && c < header.c && c >= dateColumn) { dateColumn = c; dateHeader = r; }
  }));
  if (dateColumn < 0) throw new Error(`Missing date column for: ${id}`);
  return readColumn(rows, dateColumn, header.c, Math.max(header.r, dateHeader) + 1, date1904);
}

function readColumn(rows, dateColumn, column, start, date1904) {
  const points = new Map();
  for (const row of rows.slice(start)) {
    const date = dateKey(row[dateColumn], date1904);
    const value = number(row[column]);
    if (date && value !== null) points.set(date, value);
  }
  return points;
}

function scale(points, multiplier) {
  return new Map([...points].map(([date, value]) => [date, value * multiplier]));
}

function combine(a, b, operation) {
  return new Map([...a].flatMap(([date, value]) => {
    if (!b.has(date)) return [];
    const result = operation(value, b.get(date));
    return Number.isFinite(result) ? [[date, result]] : [];
  }));
}

export function issuanceYearOverYear(points) {
  const monthly = new Map([...points].map(([date, value]) => [date.slice(0, 7) + "-01", value]));
  const growth = new Map();
  for (const [date, value] of monthly) {
    const prior = `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`;
    const base = monthly.get(prior);
    if (date >= "2025-01-01" && base > 0) growth.set(date, (value / base - 1) * 100);
  }
  return { monthly: new Map([...monthly].filter(([date]) => date >= "2025-01-01")), growth };
}

export function parseSrfOperations(payload) {
  if (!Array.isArray(payload?.repo?.operations)) throw new Error("Invalid New York Fed repo response");
  const rates = new Map();
  const operations = [...payload.repo.operations].sort((a, b) => `${a.operationDate} ${a.closeTime ?? ""}`.localeCompare(`${b.operationDate} ${b.closeTime ?? ""}`));
  for (const operation of operations) {
    if (operation.operationType !== "Repo" || operation.term !== "Overnight" || operation.auctionStatus !== "Results") continue;
    const detail = operation.details?.find((item) => item.securityType === "Treasury");
    const value = number(detail?.percentOfferingRate ?? detail?.minimumBidRate);
    if (value !== null && value >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(operation.operationDate)) rates.set(operation.operationDate, value);
  }
  if (!rates.size) throw new Error("No official overnight SRF offering rates");
  return [...rates].map(([date, value]) => ({ date, value }));
}

export async function fetchSrfRates(previous, fetcher = fetch) {
  try {
    const url = new URL(srfSource);
    url.search = new URLSearchParams({ startDate: "2025-01-01", endDate: new Date().toISOString().slice(0, 10), operationTypes: "Repo", term: "overnight" });
    const response = await fetcher(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const points = parseSrfOperations(await response.json());
    if (points[0].date > "2025-01-10") throw new Error("Incomplete SRF history");
    const merged = new Map((previous?.points ?? []).map((point) => [point.date, point]));
    for (const point of points) merged.set(point.date, point);
    return { points: [...merged.values()].sort((a, b) => a.date.localeCompare(b.date)), source: srfSource, fetchedAt: new Date().toISOString() };
  } catch (error) {
    return { points: previous?.points ?? [], source: srfSource, fetchedAt: previous?.fetchedAt ?? null,
      warning: `SRF 官方接口暂不可用${previous?.points?.length ? "，沿用已保存数据" : "，暂缺历史数据"}：${error.message}` };
  }
}

export function loadUsLiquidityData(workbook, srf) {
  if (!workbook.SheetNames.some((name) => name.startsWith("流动性-"))) return undefined;
  const onshore = rowsFor(workbook, "流动性-在岸");
  const offshore = rowsFor(workbook, "流动性-离岸");
  const credit = rowsFor(workbook, "流动性-企业债");
  const date1904 = workbook.Workbook?.WBProps?.date1904 ?? false;
  const get = (rows, id, occurrence = 0) => indicatorRows(rows, id, date1904, occurrence);
  const reserves = get(onshore, "G0005605");
  const ig = issuanceYearOverYear(get(credit, "G1132564"));
  const hy = issuanceYearOverYear(get(credit, "G1132565"));
  const series = {
    sofr: get(onshore, "M0341926"), effr: get(onshore, "G0001699"),
    "rrp-rate": get(onshore, "G1168933"), iorb: get(onshore, "N9689792"),
    srf: new Map((srf?.points ?? []).map(({ date, value }) => [date, value])),
    tail: combine(get(onshore, "G1168801"), get(onshore, "M0341926", 1), (a, b) => (a - b) * 100),
    rrp: get(onshore, "G1168932"), tga: scale(get(onshore, "G1100080"), 1 / 1000),
    reserves: scale(reserves, 1 / 1000),
    "reserve-ratio": combine(reserves, get(onshore, "G1109154"), (a, b) => b > 0 ? a / b * 100 : NaN),
    eur: readColumn(offshore, 0, 1, 1, date1904), jpy: readColumn(offshore, 0, 2, 1, date1904),
    "ig-oas": scale(get(credit, "G1139855"), 100), "hy-oas": scale(get(credit, "G1139859"), 100),
    bb: scale(get(credit, "G1139856"), 100), b: scale(get(credit, "G1139857"), 100), ccc: scale(get(credit, "G1139858"), 100),
    "ig-issuance": ig.monthly, "hy-issuance": hy.monthly, "ig-yoy": ig.growth, "hy-yoy": hy.growth,
  };
  const charts = Object.fromEntries(liquidityGroups.flatMap((group) => group.charts.map((chart) => {
    const available = chart.series.filter(({ key }) => series[key].size);
    const missingSeries = chart.series.filter(({ key }) => !series[key].size).map(({ name }) => name);
    if (missingSeries.length && !(chart.id === "corridor" && missingSeries.length === 1 && missingSeries[0] === "SRF")) {
      throw new Error(`Missing liquidity series: ${chart.title}: ${missingSeries.join(", ")}`);
    }
    const dates = [...(series[available[0]?.key]?.keys() ?? [])].filter((date) => available.every(({ key }) => series[key].has(date))).sort();
    const points = dates.map((date) => ({ date, values: chart.series.map(({ key }) => series[key].get(date) ?? null) }));
    if (!points.length) throw new Error(`No common observations: ${chart.title}`);
    return [chart.id, { points, ...(missingSeries.length ? { missingSeries } : {}) }];
  })));
  return { charts, srf: srf ?? { points: [], source: srfSource } };
}
