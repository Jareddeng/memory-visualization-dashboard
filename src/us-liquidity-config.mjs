export const liquidityGroups = [
  { id: "onshore", title: "在岸", charts: [
    { id: "corridor", title: "隔夜利率与利率走廊", unit: "%", series: [
      { key: "sofr", name: "SOFR" }, { key: "effr", name: "EFFR" },
      { key: "rrp-rate", name: "ON RRP" }, { key: "iorb", name: "IORB" }, { key: "srf", name: "SRF" },
    ] },
    { id: "repo-tail", title: "SOFR 第99百分位与 SOFR 利差", unit: "bp", series: [{ key: "tail", name: "SOFR P99 − SOFR" }] },
    { id: "rrp-balance", title: "隔夜逆回购余额（ON RRP）", unit: "十亿美元", series: [{ key: "rrp", name: "ON RRP 余额" }] },
    { id: "tga", title: "美国财政部一般账户余额（TGA）", unit: "十亿美元", series: [{ key: "tga", name: "TGA 余额" }] },
    { id: "reserves", title: "银行准备金余额及占总资产比例", unit: "十亿美元", rightUnit: "%", series: [
      { key: "reserves", name: "准备金余额" }, { key: "reserve-ratio", name: "准备金 / 银行总资产", axis: 1 },
    ] },
  ] },
  { id: "offshore", title: "离岸", charts: [
    { id: "eur-basis", title: "欧元兑美元交叉货币基差", unit: "bp", series: [{ key: "eur", name: "欧元基差" }] },
    { id: "jpy-basis", title: "日元兑美元交叉货币基差", unit: "bp", series: [{ key: "jpy", name: "日元基差" }] },
  ] },
  { id: "credit", title: "企业债", charts: [
    { id: "credit-spreads", title: "投资级与高收益企业债利差", unit: "bp", series: [
      { key: "ig-oas", name: "投资级 OAS" }, { key: "hy-oas", name: "高收益 OAS" },
    ] },
    { id: "hy-ratings", title: "高收益债利差：BB、B、CCC及以下", unit: "bp", series: [
      { key: "bb", name: "BB级 OAS" }, { key: "b", name: "B级 OAS" }, { key: "ccc", name: "CCC级及以下 OAS" },
    ] },
    { id: "issuance", title: "企业债发行额及同比增速", unit: "十亿美元", rightUnit: "%", monthly: true, series: [
      { key: "ig-issuance", name: "投资级发行额" }, { key: "hy-issuance", name: "高收益发行额" },
      { key: "ig-yoy", name: "投资级同比", axis: 1 }, { key: "hy-yoy", name: "高收益同比", axis: 1 },
    ] },
  ] },
];
