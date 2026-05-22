import { MarketData } from './types';

// Helper to generate cyclical data for sectors
const generateHistory = (
  startRatio: number,
  startMomentum: number,
  points: number,
  phase: number
): [number, number][] => {
  const history: [number, number][] = [];
  for (let i = 0; i < points; i++) {
    // Creating some circular/elliptical motion around (100, 100)
    const t = (i / 10) + phase;
    const ratio = 100 + 5 * Math.cos(t) + (Math.random() - 0.5) * 0.5;
    const momentum = 100 + 5 * Math.sin(t) + (Math.random() - 0.5) * 0.5;
    history.push([ratio, momentum]);
  }
  return history;
};

export const MARKETS: MarketData[] = [
  {
    name: 'NSE India',
    sectors: [
      { id: 'it', name: 'Nifty IT', color: '#3b82f6', history: generateHistory(102, 102, 20, 0) },
      { id: 'bank', name: 'Nifty Bank', color: '#10b981', history: generateHistory(105, 95, 20, 1) },
      { id: 'pharma', name: 'Nifty Pharma', color: '#f59e0b', history: generateHistory(98, 105, 20, 2) },
      { id: 'auto', name: 'Nifty Auto', color: '#ef4444', history: generateHistory(95, 98, 20, 3) },
      { id: 'fmcg', name: 'Nifty FMCG', color: '#8b5cf6', history: generateHistory(101, 101, 20, 4) },
      { id: 'metal', name: 'Nifty Metal', color: '#6366f1', history: generateHistory(97, 97, 20, 5) },
      { id: 'energy', name: 'Nifty Energy', color: '#ec4899', history: generateHistory(103, 103, 20, 0.5) },
      { id: 'realty', name: 'Nifty Realty', color: '#14b8a6', history: generateHistory(94, 104, 20, 1.5) },
      { id: 'infra', name: 'Nifty Infra', color: '#f97316', history: generateHistory(106, 100, 20, 2.5) },
      { id: 'media', name: 'Nifty Media', color: '#0ea5e9', history: generateHistory(92, 92, 20, 3.5) },
    ].map(s => ({ ...s, ratio: s.history[s.history.length-1][0], momentum: s.history[s.history.length-1][1] }))
  },
  {
    name: 'US Market',
    sectors: [
      { id: 'xlk', name: 'Technology (XLK)', color: '#3b82f6', history: generateHistory(104, 104, 20, 0) },
      { id: 'xlf', name: 'Financials (XLF)', color: '#10b981', history: generateHistory(101, 98, 20, 1) },
      { id: 'xlv', name: 'Healthcare (XLV)', color: '#f59e0b', history: generateHistory(99, 102, 20, 2) },
      { id: 'xly', name: 'Cons. Disc. (XLY)', color: '#ef4444', history: generateHistory(96, 97, 20, 3) },
      { id: 'xlp', name: 'Cons. Staples (XLP)', color: '#8b5cf6', history: generateHistory(100, 100, 20, 4) },
      { id: 'xli', name: 'Industrials (XLI)', color: '#6366f1', history: generateHistory(98, 98, 20, 5) },
      { id: 'xle', name: 'Energy (XLE)', color: '#ec4899', history: generateHistory(102, 105, 20, 0.5) },
    ].map(s => ({ ...s, ratio: s.history[s.history.length-1][0], momentum: s.history[s.history.length-1][1] }))
  }
];
