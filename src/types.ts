export interface SectorData {
  id: string;
  name: string;
  ratio: number;
  momentum: number;
  color: string;
  history: [number, number][]; // [RS-Ratio, RS-Momentum]
}

export interface MarketData {
  name: string;
  sectors: SectorData[];
}

export type QuadrantType = 'Leading' | 'Improving' | 'Lagging' | 'Weakening';

export type ThemeType = 'light' | 'dark' | 'contrast';

export type TimeframeType = 'intraday' | 'daily' | 'weekly' | 'monthly';

export interface BacktestResult {
  winRate: number;
  totalProfit: number;
  trades: number;
  maxDrawdown: number;
}

export interface TransitionProb {
  from: QuadrantType;
  to: { [key in QuadrantType]: number };
}
