export type LiquidityChartDefinition = {
  id: string;
  title: string;
  unit: string;
  rightUnit?: string;
  monthly?: boolean;
  series: Array<{ key: string; name: string; axis?: number }>;
};
export const liquidityGroups: Array<{ id: string; title: string; charts: LiquidityChartDefinition[] }>;
