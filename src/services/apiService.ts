import { SectorData } from '../types';
import * as OTPAuth from 'otpauth';

export interface ApiConfig {
  url: string;
  key: string;
  secret?: string;
  clientCode?: string;
  pin?: string;
  totpSecret?: string;
  headerName: string;
  brokerType?: 'generic' | 'angelone' | 'yahoofinance';
  mapping: {
    sectorName: string;
    rsRatio: string;
    rsMomentum: string;
  };
}

/**
 * Generates a TOTP token from a secret
 */
export const generateTOTP = (secret: string): string => {
  try {
    const totp = new OTPAuth.TOTP({
      secret: secret.replace(/\s+/g, ''),
      digits: 6,
      period: 30,
      algorithm: 'SHA1',
    });
    return totp.generate();
  } catch (error) {
    console.error('TOTP Generation Error:', error);
    return '';
  }
};

/**
 * Calculates RRG Coordinates (RS-Ratio and RS-Momentum)
 * Logic translated from Python Aladdin setup
 */
export const calculateRRG = (sectorCloses: number[], benchmarkCloses: number[], period: number = 14) => {
  if (sectorCloses.length < period * 2 || benchmarkCloses.length < period * 2) {
    return [];
  }

  // 1. Calculate Relative Strength (RS)
  const rs = sectorCloses.map((price, i) => price / benchmarkCloses[i]);

  // 2. Calculate RS-Ratio (X-Axis)
  // RS-Ratio = (RS / 14-period SMA of RS) * 100
  const rsRatio: number[] = [];
  for (let i = period - 1; i < rs.length; i++) {
    const window = rs.slice(i - period + 1, i + 1);
    const sma = window.reduce((a, b) => a + b, 0) / period;
    rsRatio.push((rs[i] / sma) * 100);
  }

  // 3. Calculate RS-Momentum (Y-Axis)
  // RS-Momentum = (RS-Ratio / 14-period SMA of RS-Ratio) * 100
  const rsMomentum: number[] = [];
  for (let i = period - 1; i < rsRatio.length; i++) {
    const window = rsRatio.slice(i - period + 1, i + 1);
    const sma = window.reduce((a, b) => a + b, 0) / period;
    rsMomentum.push((rsRatio[i] / sma) * 100);
  }

  // Map to history points [ratio, momentum]
  // We take the last 10 points for the trail
  const result: [number, number][] = [];
  const startIdx = Math.max(0, rsMomentum.length - 10);
  for (let i = startIdx; i < rsMomentum.length; i++) {
    // Note: rsRatio is longer than rsMomentum by (period - 1)
    // The current index i in rsMomentum corresponds to index (i + period - 1) in rsRatio
    result.push([
      parseFloat(rsRatio[i + period - 1].toFixed(2)),
      parseFloat(rsMomentum[i].toFixed(2))
    ]);
  }

  return result;
};

/**
 * Specialized login for AngelOne SmartAPI
 */
export const loginToAngelOne = async (config: ApiConfig) => {
  if (!config.clientCode || !config.pin || !config.totpSecret || !config.key) {
    throw new Error('AngelOne requires Client Code, PIN, TOTP Secret, and API Key');
  }

  const totpToken = generateTOTP(config.totpSecret);
  
  const response = await fetch('https://apiconnect.angelone.in/rest/auth/angelbroking/user/v1/loginByPassword', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-UserType': 'USER',
      'X-SourceID': 'WEB',
      'X-ClientLocalIP': '127.0.0.1',
      'X-ClientPublicIP': '127.0.0.1',
      'X-MACAddress': 'MAC_ADDRESS',
      'X-PrivateKey': config.key
    },
    body: JSON.stringify({
      clientcode: config.clientCode,
      password: config.pin,
      totp: totpToken
    })
  });

  const result = await response.json();
  if (!result.status || result.status === false) {
    throw new Error(result.message || 'AngelOne Login Failed');
  }

  return result.data; // contains jwtToken, refreshToken, feedToken
};

/**
 * Fetches Historical Candle Data from AngelOne
 */
export const fetchAngelOneHistorical = async (config: ApiConfig, token: string, symbol: string, jwtToken: string, useProxy: boolean = true) => {
  const today = new Date();
  const past = new Date();
  past.setFullYear(today.getFullYear() - 1); // 1 year of data

  const formatDate = (date: Date) => date.toISOString().split('T')[0] + " 09:15";
  const toDate = today.toISOString().split('T')[0] + " 15:30";

  const payload = {
    exchange: "NSE",
    symboltoken: token,
    interval: "ONE_WEEK",
    fromdate: formatDate(past),
    todate: toDate
  };

  const url = 'https://apiconnect.angelone.in/rest/secure/angelbroking/historical/v1/getCandleData';
  const finalUrl = useProxy ? `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}` : url;

  const response = await fetch(finalUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-UserType': 'USER',
      'X-SourceID': 'WEB',
      'Authorization': `Bearer ${jwtToken}`,
      'X-PrivateKey': config.key
    },
    body: JSON.stringify(payload)
  });

  const result = await response.json();
  if (!result.status) {
    throw new Error(`Failed to fetch ${symbol}: ${result.message}`);
  }

  // AngelOne return format: [timestamp, open, high, low, close, volume]
  // We only need the close price (index 4)
  return result.data.map((candle: any[]) => candle[4]);
};

/**
 * Specialized fetcher for Yahoo Finance summary data
 */
export const fetchYahooFinanceData = async (symbols: string[], useProxy: boolean = true): Promise<SectorData[]> => {
  // Yahoo Finance Query URL
  const querySymbols = symbols.join(',');
  const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${querySymbols}`;
  const finalUrl = useProxy ? `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}` : url;

  const response = await fetch(finalUrl);
  if (!response.ok) throw new Error('Failed to fetch from Yahoo Finance');

  const result = await response.json();
  const quotes = result.quoteResponse?.result;

  if (!quotes || !Array.isArray(quotes)) {
    throw new Error('Invalid response format from Yahoo Finance');
  }

  // Map Yahoo Finance quotes to RRG format
  // Note: We use change percentages as a proxy for RS-Ratio/Momentum for demo simplicity
  return quotes.map((quote: any, index: number) => {
    // Artificial RS calculations for visual representation since we don't have historical index data here
    const ratio = 100 + (quote.regularMarketChangePercent || 0);
    const momentum = 100 + (quote.regularMarketChange || 0);
    
    return {
      id: quote.symbol.toLowerCase(),
      name: quote.shortName || quote.symbol,
      ratio: ratio,
      momentum: momentum,
      color: `hsl(${(index * 45) % 360}, 70%, 50%)`,
      history: [[ratio, momentum]]
    };
  });
};

export const fetchLiveData = async (config: ApiConfig, useProxy: boolean = false): Promise<SectorData[]> => {
  if (config.brokerType === 'yahoofinance') {
    // Default list of major market ETFs for RRG
    const symbols = ['SPY', 'QQQ', 'IWM', 'EEM', 'GLD', 'TLT', 'VXX'];
    return fetchYahooFinanceData(symbols, useProxy);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  
  if (config.key) {
    headers[config.headerName] = config.key;
  }

  let url = config.url;
  if (useProxy) {
    // Using AllOrigins raw proxy which doesn't require manual activation like Heroku
    url = `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`;
  }

  const queryParams = new URLSearchParams();
  if (config.clientCode) queryParams.append('client_code', config.clientCode);
  if (config.totpSecret) {
    queryParams.append('token_check', 'valid');
  }

  const urlWithParams = url + (url.includes('?') ? '&' : '?') + queryParams.toString();

  try {
    const response = await fetch(urlWithParams, {
      method: 'GET',
      headers,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`API Error (${response.status}): ${errorText.substring(0, 50)}...`);
    }

    const data = await response.json();
    
    // Check for common wrapper objects (like AngelOne's {status, data: []})
    const list = Array.isArray(data) ? data : (data.data && Array.isArray(data.data) ? data.data : null);

    if (!list) {
      throw new Error('API did not return a valid list of sectors in expected format');
    }

    return list.map((item: any, index: number) => ({
      id: item[config.mapping.sectorName]?.toString().toLowerCase().replace(/\s+/g, '-') || `sector-${index}`,
      name: item[config.mapping.sectorName] || 'Unknown',
      ratio: parseFloat(item[config.mapping.rsRatio]) || 100,
      momentum: parseFloat(item[config.mapping.rsMomentum]) || 100,
      color: `hsl(${(index * 137.5) % 360}, 70%, 50%)`,
      history: [[parseFloat(item[config.mapping.rsRatio]) || 100, parseFloat(item[config.mapping.rsMomentum]) || 100]]
    }));
  } catch (error) {
    console.error('Fetch Live Data Error:', error);
    throw error;
  }
};
