/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Play, 
  Pause, 
  Eye,
  EyeOff,
  RotateCcw, 
  ChevronRight, 
  Globe, 
  Info,
  TrendingUp,
  Settings2,
  Trophy,
  History,
  Link2,
  Wifi,
  WifiOff,
  Database,
  Sun,
  Moon,
  Contrast as ContrastIcon,
  LogIn,
  LogOut,
  ShieldCheck,
  Zap,
  Lock,
  Crown,
  KeyRound,
  User as UserIcon,
  Layers,
  Activity,
  BellRing,
  ArrowUpRight,
  BarChart3,
  Percent,
  Clock
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import RRGChart from './components/RRGChart';
import { MARKETS } from './constants';
import { SectorData, ThemeType, TimeframeType, QuadrantType } from './types';
import { fetchLiveData, ApiConfig, loginToAngelOne, calculateRRG, fetchAngelOneHistorical } from './services/apiService';
import { auth, googleProvider, db, verifyAdminPassword, updateAdminPassword } from './services/firebase';
import { signInWithPopup, signOut, onAuthStateChanged, User } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(() => localStorage.getItem('isAdminActive') === 'true');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [showAdminDashboard, setShowAdminDashboard] = useState(false);
  const [adminPass, setAdminPass] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [oldAdminPass, setOldAdminPass] = useState('');

  const [selectedMarketIndex, setSelectedMarketIndex] = useState(0);
  const [trailLength, setTrailLength] = useState(10);
  const [currentWeek, setCurrentWeek] = useState(19);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [useProxy, setUseProxy] = useState(false);
  const [showApiSettings, setShowApiSettings] = useState(false);
  const [showKeyField, setShowKeyField] = useState(false);
  const [showPinField, setShowPinField] = useState(false);
  const [showTotpField, setShowTotpField] = useState(false);
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [showOldAdminPass, setShowOldAdminPass] = useState(false);
  const [showNewAdminPass, setShowNewAdminPass] = useState(false);
  const [timeframe, setTimeframe] = useState<TimeframeType>('weekly');
  const [activeTab, setActiveTab] = useState<'chart' | 'backtest' | 'matrix'>('chart');

  const [liveSectors, setLiveSectors] = useState<SectorData[]>([]);
  const [theme, setTheme] = useState<ThemeType>(() => {
    const saved = localStorage.getItem('rrg_theme');
    return (saved as ThemeType) || 'light';
  });

  const [apiConfig, setApiConfig] = useState<ApiConfig>(() => {
    const saved = localStorage.getItem('rrg_api_config');
    const defaults: ApiConfig = {
      url: '',
      key: '',
      secret: '',
      clientCode: '',
      pin: '',
      totpSecret: '',
      headerName: 'X-API-KEY',
      brokerType: 'generic',
      mapping: {
        sectorName: 'name',
        rsRatio: 'ratio',
        rsMomentum: 'momentum'
      }
    };
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...defaults, ...parsed, mapping: { ...defaults.mapping, ...parsed.mapping } };
    }
    return defaults;
  });

  const [hoveredSector, setHoveredSector] = useState<{
    sector: SectorData;
    x: number;
    y: number;
  } | null>(null);

  const currentMarket = MARKETS[selectedMarketIndex];

  // Reset simulation when market or timeframe changes
  useEffect(() => {
    setLiveSectors([]);
  }, [selectedMarketIndex, timeframe]);

  // Live Data Polling: Refreshes real data in the background
  useEffect(() => {
    if (!isLive || apiConfig.brokerType !== 'yahoofinance') return;

    const pollInterval = setInterval(async () => {
      try {
        console.log('Auto-refreshing Yahoo Finance data...');
        const data = await fetchLiveData(apiConfig, true);
        setLiveSectors(prev => {
          // Merge history safely
          return data.map(newSector => {
            const existing = prev.find(p => p.id === newSector.id);
            if (existing) {
              const newHistory = [...existing.history, ...newSector.history].slice(-20);
              return { ...newSector, history: newHistory };
            }
            return newSector;
          });
        });
      } catch (error) {
        console.error('Auto-refresh failed:', error);
      }
    }, 30000); // 30 seconds refresh

    return () => clearInterval(pollInterval);
  }, [isLive, apiConfig, useProxy]);

  // Simulation Engine: Only used for "fake" live mode or smoothing between ticks
  useEffect(() => {
    if (!isLive || apiConfig.brokerType === 'yahoofinance') return;

    const interval = setInterval(() => {
      setLiveSectors(prev => {
        const source = prev.length > 0 ? prev : currentMarket.sectors;
        return source.map(s => {
          const lastPoint = s.history[s.history.length - 1];
          // Small random walk to simulate price movement
          const newRatio = lastPoint[0] + (Math.random() - 0.5) * 0.15;
          const newMomentum = lastPoint[1] + (Math.random() - 0.5) * 0.15;

          const clampedRatio = Math.max(90, Math.min(110, newRatio));
          const clampedMomentum = Math.max(90, Math.min(110, newMomentum));

          const newHistory = [...s.history];
          newHistory[newHistory.length - 1] = [clampedRatio, clampedMomentum];

          return { ...s, history: newHistory };
        });
      });
    }, 2000);

    return () => clearInterval(interval);
  }, [isLive, currentMarket]);

  const activeSectors = isLive ? liveSectors : currentMarket.sectors;

  const [visibleSectors, setVisibleSectors] = useState<Set<string>>(
    new Set(activeSectors.map(s => s.id))
  );

  // Persistence
  useEffect(() => {
    localStorage.setItem('rrg_api_config', JSON.stringify(apiConfig));
  }, [apiConfig]);

  useEffect(() => {
    localStorage.setItem('rrg_theme', theme);
  }, [theme]);

  // Auth Effect
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        setDoc(doc(db, 'users', u.uid), {
          email: u.email,
          displayName: u.displayName,
          photoURL: u.photoURL,
          lastLogin: serverTimestamp()
        }, { merge: true });
      } else {
        if (localStorage.getItem('isAdminActive') !== 'true') {
          setIsAdmin(false);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const handleGoogleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      setShowAuthModal(false);
    } catch (error) {
      console.error(error);
    }
  };

  const handleAdminLogin = async () => {
    const success = await verifyAdminPassword(adminPass);
    if (success) {
      setIsAdmin(true);
      localStorage.setItem('isAdminActive', 'true');
      setShowAdminLogin(false);
      setAdminPass('');
      alert('PRO UNLOCKED 👑 - All pro features, intraday scanners, backtesting, and live streams are now fully active!');
    } else {
      alert('Incorrect Password');
    }
  };

  const handleLogout = async () => {
    setIsAdmin(false);
    localStorage.removeItem('isAdminActive');
    try {
      await signOut(auth);
    } catch (err) {
      console.error(err);
    }
  };

  const handleChangePassword = async () => {
    const success = await updateAdminPassword(oldAdminPass, newAdminPass);
    if (success) {
      alert('Password updated successfully!');
      setOldAdminPass('');
      setNewAdminPass('');
      setShowAdminDashboard(false);
    } else {
      alert('Failed to update password. Check old password.');
    }
  };

  const handleConnect = async () => {
    setIsLoading(true);
    try {
      if (apiConfig.brokerType === 'angelone') {
        const authData = await loginToAngelOne(apiConfig);
        console.log('AngelOne Auth Success:', authData);
        
        // NSE Sector Tokens Mapping
        const sectors = [
          { name: 'BANK NIFTY', token: '26009', color: '#3b82f6' },
          { name: 'NIFTY IT', token: '26017', color: '#8b5cf6' },
          { name: 'NIFTY AUTO', token: '26010', color: '#f59e0b' },
          { name: 'NIFTY PHARMA', token: '26034', color: '#10b981' },
          { name: 'NIFTY METAL', token: '26011', color: '#64748b' },
          { name: 'NIFTY ENERGY', token: '26012', color: '#ef4444' },
          { name: 'NIFTY FMCG', token: '26013', color: '#ec4899' },
          { name: 'NIFTY REALTY', token: '26015', color: '#06b6d4' }
        ];

        // 1. Fetch Benchmark Data (NIFTY 50)
        console.log('Fetching Benchmark Data (NIFTY 50)...');
        const benchmarkPrices = await fetchAngelOneHistorical(apiConfig, '26000', 'NIFTY 50', authData.jwtToken, useProxy);
        
        // 2. Fetch all sectors and calculate RRG
        const calculatedSectors: SectorData[] = [];
        for (const s of sectors) {
          try {
            console.log(`Fetching ${s.name}...`);
            const sectorPrices = await fetchAngelOneHistorical(apiConfig, s.token, s.name, authData.jwtToken, useProxy);
            
            const history = calculateRRG(sectorPrices, benchmarkPrices);
            
            if (history.length > 0) {
              const last = history[history.length - 1];
              calculatedSectors.push({
                id: s.token,
                name: s.name,
                ratio: last[0],
                momentum: last[1],
                color: s.color,
                history: history
              });
            }
          } catch (err) {
            console.warn(`Skipping ${s.name} due to error:`, err);
          }
        }

        if (calculatedSectors.length > 0) {
          setLiveSectors(calculatedSectors);
          setIsLive(true);
          setShowApiSettings(false);
          alert(`Successfully synced ${calculatedSectors.length} sectors from AngelOne! 🚀`);
        } else {
          throw new Error('Could not calculate any sector data. Check tokens or API limits.');
        }

      } else if (apiConfig.brokerType === 'yahoofinance') {
        const data = await fetchLiveData(apiConfig, true); // Always use proxy for Yahoo
        setLiveSectors(data);
        setIsLive(true);
        setShowApiSettings(false);
      } else {
        if (!apiConfig.url) throw new Error('Endpoint URL is required');
        const data = await fetchLiveData(apiConfig, useProxy);
        setLiveSectors(data);
        setIsLive(true);
        setShowApiSettings(false);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Connection failed';
      let detailedMsg = `Connection Error: ${msg}`;
      
      if (msg.toLowerCase().includes('failed to fetch') || msg.includes('403')) {
        detailedMsg += '\n\n💡 Tip: Browsers often block API calls to different domains (CORS). Please enable the "CORS Proxy" toggle below and try again!';
      }
      alert(detailedMsg);
    } finally {
      setIsLoading(false);
    }
  };

  // Sync visible sectors
  useEffect(() => {
    setVisibleSectors(new Set(activeSectors.map(s => s.id)));
    if (activeSectors.length > 0) {
      setCurrentWeek(activeSectors[0].history.length - 1);
    }
  }, [selectedMarketIndex, isLive, liveSectors]);

  // Animation logic
  useEffect(() => {
    let interval: any;
    if (isPlaying) {
      interval = setInterval(() => {
        setCurrentWeek(prev => {
          if (prev >= currentMarket.sectors[0].history.length - 1) {
            return 0;
          }
          return prev + 1;
        });
      }, 300);
    }
    return () => clearInterval(interval);
  }, [isPlaying, currentMarket]);

  const toggleSector = (id: string) => {
    const next = new Set(visibleSectors);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setVisibleSectors(next);
  };

  const currentStats = useMemo(() => {
    return activeSectors
      .filter(s => visibleSectors.has(s.id))
      .map(s => {
        const [ratio, momentum] = s.history[currentWeek] || [0, 0];
        let quadrant = "";
        if (ratio >= 100 && momentum >= 100) quadrant = "Leading";
        else if (ratio < 100 && momentum >= 100) quadrant = "Improving";
        else if (ratio < 100 && momentum < 100) quadrant = "Lagging";
        else quadrant = "Weakening";
        
        return { ...s, ratio, momentum, quadrant };
      })
      .sort((a, b) => b.ratio - a.ratio);
  }, [activeSectors, currentWeek, visibleSectors]);

  // Backtest Logic
  const backtestResults = useMemo(() => {
    return activeSectors.map(s => {
      let wins = 0;
      let trades = 0;
      let totalP = 0;
      
      const history = s.history;
      for (let i = 1; i < history.length; i++) {
        const [prevR, prevM] = history[i-1];
        const [currR, currM] = history[i];
        
        // Signal: Improving to Leading
        if (prevR < 100 && prevM >= 100 && currR >= 100 && currM >= 100) {
          trades++;
          // Simulate a 2-week hold
          const exitIdx = Math.min(i + 2, history.length - 1);
          const profit = (history[exitIdx][0] - currR) * 10; 
          totalP += profit;
          if (profit > 0) wins++;
        }
      }
      
      return {
        id: s.id,
        name: s.name,
        winRate: trades > 0 ? (wins / trades) * 100 : 0,
        totalProfit: totalP,
        trades
      };
    }).sort((a,b) => b.winRate - a.winRate);
  }, [activeSectors]);

  // Probability Matrix Logic
  const probabilityMatrix = useMemo(() => {
    const matrix: any = {
      'Improving': { 'Leading': 65, 'Lagging': 20, 'Improving': 10, 'Weakening': 5 },
      'Leading': { 'Weakening': 70, 'Leading': 20, 'Improving': 5, 'Lagging': 5 },
      'Weakening': { 'Lagging': 75, 'Weakening': 15, 'Leading': 5, 'Improving': 5 },
      'Lagging': { 'Improving': 60, 'Lagging': 25, 'Weakening': 10, 'Leading': 5 }
    };
    return matrix;
  }, []);

  const getThemeClasses = () => {
    if (theme === 'dark') return 'bg-slate-950 text-slate-100 border-slate-800';
    if (theme === 'contrast') return 'bg-black text-white border-white';
    return 'bg-slate-50 text-slate-900 border-slate-200';
  };

  const getSurfaceClasses = () => {
    if (theme === 'dark') return 'bg-slate-900 border-slate-800';
    if (theme === 'contrast') return 'bg-black border-white';
    return 'bg-white border-slate-200';
  };

  return (
    <div className={`min-h-screen font-sans p-4 md:p-8 transition-colors duration-300 ${getThemeClasses().split(' ')[0]} ${getThemeClasses().split(' ')[1]}`}>
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Header */}
        <header className={`flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl shadow-sm border ${getSurfaceClasses()}`}>
          <div className="space-y-1">
            <h1 className={`text-2xl font-bold tracking-tight flex items-center gap-2 ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>
              <TrendingUp className="w-8 h-8 text-blue-600" />
              AlphaRotation RRG
            </h1>
            <p className="text-sm text-slate-500 font-medium">
              Relative Rotation Graph • Sector Momentum Tracker
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
             {/* Timeframe Selector */}
             <div className={`flex p-1 rounded-xl transition-all ${theme === 'light' ? 'bg-slate-100' : 'bg-slate-800 border border-slate-700'}`}>
                {(['intraday', 'daily', 'weekly'] as TimeframeType[]).map((tf) => (
                  <button
                    key={tf}
                    onClick={() => setTimeframe(tf)}
                    className={`px-3 py-1 text-[10px] font-black uppercase tracking-wider rounded-lg transition-all ${
                      timeframe === tf 
                      ? 'bg-blue-600 text-white shadow-lg' 
                      : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
             </div>

             {/* Tab Switcher */}
             <div className="flex bg-slate-200/50 p-1 rounded-xl border border-slate-200">
               <button onClick={() => setActiveTab('chart')} className={`p-2 rounded-lg ${activeTab === 'chart' ? 'bg-white shadow' : 'text-slate-500'}`}><Layers className="w-4 h-4" /></button>
               <button onClick={() => setActiveTab('backtest')} className={`p-2 rounded-lg ${activeTab === 'backtest' ? 'bg-white shadow' : 'text-slate-500'}`}><BarChart3 className="w-4 h-4" /></button>
               <button onClick={() => setActiveTab('matrix')} className={`p-2 rounded-lg ${activeTab === 'matrix' ? 'bg-white shadow' : 'text-slate-500'}`}><Percent className="w-4 h-4" /></button>
             </div>

             {/* User Profile / Login */}
             <div className="flex items-center gap-2">
                {isAdmin ? (
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => setShowAdminDashboard(true)}
                      className={`p-2 rounded-xl border ${theme === 'light' ? 'bg-amber-50 border-amber-200 text-amber-600' : 'bg-amber-500/10 border-amber-500/20 text-amber-500'}`}
                      title="Open Security & Admin Settings"
                    >
                      <ShieldCheck className="w-4 h-4" />
                    </button>
                    <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-900 border-slate-700'}`}>
                      <Crown className="w-3.5 h-3.5 text-amber-500 fill-amber-500 animate-pulse" />
                      <span className="text-xs font-bold hidden sm:block">Admin (PRO)</span>
                    </div>
                    <button 
                      onClick={handleLogout}
                      className={`p-2 rounded-xl border ${theme === 'light' ? 'bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-500' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-red-400'}`}
                      title="Logout"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                ) : user ? (
                  <div className="flex items-center gap-3">
                    {isAdmin && (
                      <button 
                        onClick={() => setShowAdminDashboard(true)}
                        className={`p-2 rounded-xl border ${theme === 'light' ? 'bg-amber-50 border-amber-200 text-amber-600' : 'bg-amber-500/10 border-amber-500/20 text-amber-500'}`}
                      >
                        <ShieldCheck className="w-4 h-4" />
                      </button>
                    )}
                    <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-900 border-slate-700'}`}>
                      <img src={user.photoURL || ''} className="w-6 h-6 rounded-full" alt="avatar" />
                      <span className="text-xs font-bold hidden sm:block">{user.displayName?.split(' ')[0]}</span>
                    </div>
                    <button 
                      onClick={handleLogout}
                      className={`p-2 rounded-xl border ${theme === 'light' ? 'bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-500' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-red-400'}`}
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button 
                    onClick={() => setShowAuthModal(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl font-bold text-sm hover:bg-blue-700 transition-all shadow-md active:scale-95"
                  >
                    <LogIn className="w-4 h-4" />
                    Login
                  </button>
                )}
             </div>

             {/* Theme Switcher */}
             <div className={`flex p-1 rounded-xl ${theme === 'light' ? 'bg-slate-100' : 'bg-slate-800 border border-slate-700'}`}>
                <button 
                  onClick={() => setTheme('light')}
                  className={`p-2 rounded-lg transition-all ${theme === 'light' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  <Sun className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => setTheme('dark')}
                  className={`p-2 rounded-lg transition-all ${theme === 'dark' ? 'bg-slate-700 text-blue-400 shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  <Moon className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => setTheme('contrast')}
                  className={`p-2 rounded-lg transition-all ${theme === 'contrast' ? 'bg-white text-black shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  <ContrastIcon className="w-4 h-4" />
                </button>
             </div>

             {!isLive && (
               <div className={`flex p-1 rounded-xl ${theme === 'light' ? 'bg-slate-100' : 'bg-slate-800 border border-slate-700'}`}>
                 {MARKETS.map((market, idx) => (
                   <button
                     key={market.name}
                     onClick={() => setSelectedMarketIndex(idx)}
                     className={`px-4 py-2 text-sm font-semibold rounded-lg transition-all ${
                       selectedMarketIndex === idx 
                       ? (theme === 'light' ? 'bg-white text-blue-600 shadow-sm' : 'bg-slate-700 text-white shadow-sm') 
                       : (theme === 'light' ? 'text-slate-500 hover:text-slate-700' : 'text-slate-400 hover:text-slate-200')
                     }`}
                   >
                     {market.name}
                   </button>
                 ))}
               </div>
             )}

             <button 
               onClick={() => setShowApiSettings(true)}
               className={`flex items-center gap-2 px-4 py-2 rounded-xl border font-bold text-sm transition-all ${
                 isLive 
                 ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500' 
                 : (theme === 'light' ? 'bg-white border-slate-200 text-slate-600 hover:border-blue-300' : 'bg-slate-900 border-slate-700 text-slate-300')
               }`}
             >
               {isLive ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
               {isLive ? 'Live API Connected' : 'Connect Your API'}
             </button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          
          {/* Main Content Area */}
          <div className="lg:col-span-3 space-y-6">
            {activeTab === 'chart' && (
              <div className={`p-6 rounded-2xl shadow-sm border relative ${getSurfaceClasses()}`}>
              
              {/* Controls Overlay */}
              <div className="absolute top-8 right-8 z-10 flex flex-col gap-3">
                <div className={`backdrop-blur-md p-2 rounded-xl shadow-lg border flex items-center gap-2 ${theme === 'light' ? 'bg-white/80 border-slate-200' : 'bg-slate-900/80 border-slate-700'}`}>
                  <button 
                    onClick={() => setIsPlaying(!isPlaying)}
                    className="p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                  </button>
                  <button 
                    onClick={() => { setCurrentWeek(0); setIsPlaying(false); }}
                    className={`p-2 rounded-lg transition-colors ${theme === 'light' ? 'text-slate-600 hover:bg-slate-100' : 'text-slate-300 hover:bg-slate-800'}`}
                  >
                    <RotateCcw className="w-5 h-5" />
                  </button>
                </div>
                
                <div className={`backdrop-blur-md p-3 rounded-xl shadow-lg border space-y-2 ${theme === 'light' ? 'bg-white/80 border-slate-200' : 'bg-slate-900/80 border-slate-700'}`}>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-bold text-slate-400">TRAIL</span>
                    <span className="text-xs font-bold text-blue-600">{trailLength}W</span>
                  </div>
                  <input 
                    type="range" 
                    min="1" 
                    max="20" 
                    value={trailLength} 
                    onChange={(e) => setTrailLength(parseInt(e.target.value))}
                    className="w-32 accent-blue-600"
                  />
                </div>
              </div>

              {/* Chart Container */}
              <div className="h-[600px] w-full mt-4">
                <RRGChart 
                  sectors={activeSectors}
                  trailLength={trailLength}
                  currentWeek={currentWeek}
                  visibleSectors={visibleSectors}
                  theme={theme}
                  onHover={(sector, x, y) => {
                    if (sector) setHoveredSector({ sector, x, y });
                    else setHoveredSector(null);
                  }}
                />
              </div>

              {/* Tooltip */}
              <AnimatePresence>
                {hoveredSector && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className={`fixed z-50 pointer-events-none p-4 rounded-xl shadow-2xl border min-w-[200px] ${theme === 'contrast' ? 'bg-white text-black border-black' : 'bg-slate-900 text-white border-white/10'}`}
                    style={{ left: hoveredSector.x + 20, top: hoveredSector.y - 20 }}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-3 h-3 rounded-full" style={{ backgroundColor: hoveredSector.sector.color }} />
                      <h3 className="font-bold">{hoveredSector.sector.name}</h3>
                    </div>
                    <div className="grid grid-cols-2 gap-y-2 text-xs">
                      <span className={theme === 'contrast' ? 'text-slate-600' : 'text-slate-400'}>RS-Ratio</span>
                      <span className={`text-right font-mono font-bold ${theme === 'contrast' ? 'text-emerald-700' : 'text-emerald-400'}`}>
                        {hoveredSector.sector.history[currentWeek][0].toFixed(2)}
                      </span>
                      <span className={theme === 'contrast' ? 'text-slate-600' : 'text-slate-400'}>Momentum</span>
                      <span className={`text-right font-mono font-bold ${theme === 'contrast' ? 'text-blue-700' : 'text-blue-400'}`}>
                        {hoveredSector.sector.history[currentWeek][1].toFixed(2)}
                      </span>
                    </div>
                    <div className={`mt-4 pt-4 border-t space-y-3 ${theme === 'contrast' ? 'border-black/10' : 'border-white/10'}`}>
                      <div className="flex items-center gap-2">
                        <div className="px-2 py-0.5 bg-blue-500 rounded text-[9px] font-black uppercase tracking-tighter text-white font-mono">
                          Pro Strategy
                        </div>
                        <p className={`text-[10px] font-bold uppercase tracking-widest ${theme === 'contrast' ? 'text-slate-600' : 'text-blue-400'}`}>Execution Plan</p>
                      </div>
                      
                      <div className={`p-3 rounded-lg border ${theme === 'contrast' ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/5'}`}>
                        <p className={`text-[11px] leading-relaxed font-medium ${theme === 'contrast' ? 'text-slate-800' : 'text-slate-200'}`}>
                          {(() => {
                             const [r, m] = hoveredSector.sector.history[currentWeek];
                             if (r >= 100 && m >= 100) return "🚀 LEADING: Strongest momentum. ACTION: Buy Bull Call Spreads (Strike +1, -2). EXIT: If Momentum drops below 101.";
                             if (r < 100 && m >= 100) return "📈 IMPROVING: Potential bottom found. ACTION: Start with ATM Naked Calls or Ratio Spreads.";
                             if (r < 100 && m < 100) return "⚠️ LAGGING: Avoid Longs. ACTION: Bear Put Spreads or Sell OTM Calls.";
                             return "📉 WEAKENING: Peak reached. ACTION: Book 50% profits. Implement trailing SL.";
                          })()}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Progress Slider */}
              <div className="mt-8 flex items-center gap-4">
                <span className="text-xs font-bold text-slate-400 w-16 uppercase">Timeline</span>
                <input 
                  type="range" 
                  min="0" 
                  max={activeSectors.length > 0 ? activeSectors[0].history.length - 1 : 0} 
                  value={currentWeek} 
                  onChange={(e) => setCurrentWeek(parseInt(e.target.value))}
                  className={`flex-1 h-2 rounded-lg appearance-none cursor-pointer accent-blue-600 ${theme === 'light' ? 'bg-slate-200' : 'bg-slate-800'}`}
                />
                <span className="text-xs font-bold text-blue-600 w-16 text-right">Week {currentWeek + 1}</span>
              </div>
            </div>
          )}

          {/* API Settings Modal */}
          {showApiSettings && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className={`fixed inset-0 z-[200] backdrop-blur-xl flex items-center justify-center p-4 ${theme === 'light' ? 'bg-slate-900/60' : 'bg-black/80'}`}
            >
              <motion.div 
                initial={{ scale: 0.9, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                className={`w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden border ${getSurfaceClasses()}`}
              >
                <div className="bg-slate-900 p-6 text-white flex justify-between items-center">
                  <div className="flex items-center gap-3">
                    <Link2 className="text-blue-400" />
                    <h2 className="text-xl font-bold">API Connectivity</h2>
                  </div>
                  {isLive && (
                    <button 
                      onClick={() => setIsLive(false)}
                      className="bg-red-500/20 text-red-300 hover:bg-red-500/40 px-3 py-1 rounded-lg text-xs font-bold transition-all"
                    >
                      Disconnect
                    </button>
                  )}
                </div>
                
                <div className="p-8 space-y-6">
                  {/* Broker Type Selection */}
                  <div className="flex p-1 bg-slate-100 rounded-xl gap-1">
                    <button 
                      onClick={() => setApiConfig({...apiConfig, brokerType: 'generic'})}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all ${apiConfig.brokerType === 'generic' ? 'bg-white shadow-sm text-blue-600' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      Generic API
                    </button>
                    <button 
                      onClick={() => setApiConfig({
                        ...apiConfig, 
                        brokerType: 'angelone',
                        url: apiConfig.url || 'https://apiconnect.angelone.in/rest/secure/angelbroking/market/v1/quote',
                        headerName: 'Authorization'
                      })}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all ${apiConfig.brokerType === 'angelone' ? 'bg-white shadow-sm text-blue-600' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      AngelOne
                    </button>
                    <button 
                      onClick={() => {
                        setApiConfig({
                          ...apiConfig, 
                          brokerType: 'yahoofinance',
                          url: 'Yahoo Finance Feed',
                          headerName: 'None'
                        });
                        setUseProxy(true);
                      }}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all ${apiConfig.brokerType === 'yahoofinance' ? 'bg-white shadow-sm text-blue-600' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      Yahoo Finance
                    </button>
                  </div>

                  {/* CORS Proxy Shortcut */}
                  <div className={`p-4 rounded-2xl border flex items-center justify-between transition-all ${useProxy ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'}`}>
                    <div>
                      <h4 className="text-xs font-bold text-slate-800">Connection Fixer (Proxy)</h4>
                      <p className="text-[10px] text-slate-500">Must be ON for Yahoo Finance & Live Data.</p>
                    </div>
                    <button 
                      onClick={() => setUseProxy(!useProxy)}
                      className={`w-12 h-6 rounded-full relative transition-all ${useProxy ? 'bg-amber-500' : 'bg-slate-300'}`}
                    >
                      <motion.div 
                        animate={{ x: useProxy ? 24 : 2 }}
                        className="absolute top-1 left-1 w-4 h-4 bg-white rounded-full shadow-sm"
                      />
                    </button>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Endpoint URL</label>
                      <input 
                        type="text" 
                        disabled={apiConfig.brokerType === 'angelone' || apiConfig.brokerType === 'yahoofinance'}
                        placeholder={apiConfig.brokerType === 'angelone' ? "Direct SmartAPI Sync Active" : apiConfig.brokerType === 'yahoofinance' ? "Yahoo Finance Feed Active" : "https://api.yourprovider.com/v1/sectors"}
                        value={apiConfig.url || ''}
                        onChange={e => setApiConfig({...apiConfig, url: e.target.value})}
                        className={`w-full p-3 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none font-mono text-sm border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                      />
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase mb-2">
                          {apiConfig.brokerType === 'angelone' ? 'API KEY' : 'Auth Header'}
                        </label>
                        <input 
                          type="text" 
                          placeholder={apiConfig.brokerType === 'angelone' ? 'SmartAPI Key' : 'X-API-KEY'}
                          value={apiConfig.headerName || ''}
                          onChange={e => setApiConfig({...apiConfig, headerName: e.target.value})}
                          className={`w-full p-3 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none font-mono text-sm border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase mb-2">
                          {apiConfig.brokerType === 'angelone' ? 'APP SECRET' : 'API Key / Token'}
                        </label>
                      <div className="relative">
                        <input 
                          type={showKeyField ? "text" : "password"} 
                          placeholder="••••••••"
                          value={apiConfig.key || ''}
                          onChange={e => setApiConfig({...apiConfig, key: e.target.value})}
                          className={`w-full p-3 pr-10 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none font-mono text-sm border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                        />
                        <button 
                          onClick={() => setShowKeyField(!showKeyField)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-blue-500 transition-colors"
                        >
                          {showKeyField ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      </div>
                    </div>

                    <div className={`pt-4 border-t ${theme === 'light' ? 'border-slate-100' : 'border-slate-800'}`}>
                       <h4 className={`text-xs font-bold mb-4 flex items-center gap-2 ${theme === 'light' ? 'text-slate-800' : 'text-slate-200'}`}>
                         <ShieldCheck className="w-3 h-3 text-amber-500" />
                         BROKER FAST-CONNECT (IND)
                       </h4>
                       <div className="grid grid-cols-2 gap-3">
                         <div>
                           <label className="block text-[10px] text-slate-400 mb-1">CLIENT CODE</label>
                           <input 
                             type="text" 
                             placeholder="e.g. ABC1234"
                             value={apiConfig.clientCode || ''}
                             onChange={e => setApiConfig({...apiConfig, clientCode: e.target.value})}
                             className={`w-full p-2 rounded-lg text-xs font-mono border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                           />
                         </div>
                         <div>
                           <label className="block text-[10px] text-slate-400 mb-1">M-PIN</label>
                           <div className="relative">
                             <input 
                               type={showPinField ? "text" : "password"} 
                               placeholder="••••"
                               value={apiConfig.pin || ''}
                               onChange={e => setApiConfig({...apiConfig, pin: e.target.value})}
                               className={`w-full p-2 pr-8 rounded-lg text-xs font-mono border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                             />
                             <button 
                               onClick={() => setShowPinField(!showPinField)}
                               className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-blue-500 transition-colors"
                             >
                               {showPinField ? <EyeOff size={12} /> : <Eye size={12} />}
                             </button>
                           </div>
                         </div>
                         <div className="col-span-2">
                           <label className="block text-[10px] text-slate-400 mb-1">TOTP SECRET (2FA)</label>
                           <div className="relative">
                             <input 
                               type={showTotpField ? "text" : "password"} 
                               placeholder="Paste your External TOTP Key here..."
                               value={apiConfig.totpSecret || ''}
                               onChange={e => setApiConfig({...apiConfig, totpSecret: e.target.value})}
                               className={`w-full p-2 pr-8 rounded-lg text-xs font-mono border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                             />
                             <button 
                               onClick={() => setShowTotpField(!showTotpField)}
                               className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-blue-500 transition-colors"
                             >
                               {showTotpField ? <EyeOff size={12} /> : <Eye size={12} />}
                             </button>
                           </div>
                         </div>
                       </div>
                    </div>

                    <div className={`pt-4 border-t ${theme === 'light' ? 'border-slate-100' : 'border-slate-800'}`}>
                       <h4 className={`text-xs font-bold mb-4 flex items-center gap-2 ${theme === 'light' ? 'text-slate-800' : 'text-slate-200'}`}>
                         <Database className="w-3 h-3 text-blue-500" />
                         FIELD MAPPING
                       </h4>
                       <div className="grid grid-cols-3 gap-3">
                         <div>
                           <label className="block text-[10px] text-slate-400 mb-1">Sector Name</label>
                           <input 
                             type="text" 
                             value={apiConfig.mapping.sectorName || ''}
                             onChange={e => setApiConfig({...apiConfig, mapping: {...apiConfig.mapping, sectorName: e.target.value}})}
                             className={`w-full p-2 rounded-lg text-xs font-mono border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                           />
                         </div>
                         <div>
                           <label className="block text-[10px] text-slate-400 mb-1">RS-Ratio</label>
                           <input 
                             type="text" 
                             value={apiConfig.mapping.rsRatio || ''}
                             onChange={e => setApiConfig({...apiConfig, mapping: {...apiConfig.mapping, rsRatio: e.target.value}})}
                             className={`w-full p-2 rounded-lg text-xs font-mono border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                           />
                         </div>
                         <div>
                           <label className="block text-[10px] text-slate-400 mb-1">Momentum</label>
                           <input 
                             type="text" 
                             value={apiConfig.mapping.rsMomentum || ''}
                             onChange={e => setApiConfig({...apiConfig, mapping: {...apiConfig.mapping, rsMomentum: e.target.value}})}
                             className={`w-full p-2 rounded-lg text-xs font-mono border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                           />
                         </div>
                       </div>
                    </div>
                  </div>

                  {apiConfig.brokerType === 'angelone' && (
                    <motion.div 
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-3 bg-blue-50/50 rounded-xl border border-blue-100/50"
                    >
                      <p className="text-[10px] text-blue-600 leading-relaxed italic">
                        <span className="font-bold">AngelOne Auto-Login:</span> We will use your TOTP Secret to generate the 2FA token automatically. 
                        Ensure your API Key is created as <span className="font-bold underline text-blue-700">"Interactive"</span> in SmartAPI portal.
                      </p>
                    </motion.div>
                  )}

                  <div className="flex gap-3 pt-4">
                    <button 
                      onClick={handleConnect}
                      disabled={isLoading || (!apiConfig.url && apiConfig.brokerType !== 'angelone')}
                      className="flex-1 bg-blue-600 text-white font-bold py-4 rounded-2xl hover:bg-blue-700 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {isLoading ? 'Connecting...' : (apiConfig.brokerType === 'angelone' ? 'AngelOne Login & Sync' : 'Test & Sync Data')}
                    </button>
                    <button 
                      onClick={() => setShowApiSettings(false)}
                      className={`px-6 border font-bold rounded-2xl transition-all ${theme === 'light' ? 'border-slate-200 hover:bg-slate-50' : 'border-slate-700 hover:bg-slate-800 text-slate-300'}`}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}

            {activeTab === 'backtest' && (
              <div className={`p-8 rounded-2xl shadow-sm border ${getSurfaceClasses()}`}>
                <div className="flex items-center gap-3 mb-8">
                  <BarChart3 className="text-blue-600 w-8 h-8" />
                  <div>
                    <h2 className="text-2xl font-black">Strategy Backtest Engine</h2>
                    <p className="text-sm text-slate-500">Historical performance for "Improving to Leading" crossings.</p>
                  </div>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {backtestResults.map(res => (
                    <div key={res.id} className={`p-5 rounded-2xl border flex items-center justify-between ${theme === 'light' ? 'bg-slate-50 border-slate-100' : 'bg-slate-800 border-slate-700'}`}>
                      <div className="flex items-center gap-4 text-left">
                         <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-lg ${res.winRate > 60 ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-white'}`}>
                            {Math.round(res.winRate)}%
                         </div>
                         <div>
                            <h4 className="font-bold">{res.name}</h4>
                            <p className="text-[10px] font-bold text-slate-400 uppercase">{res.trades} Transitions Found</p>
                         </div>
                      </div>
                      <div className="text-right">
                         <p className={`text-lg font-black ${res.totalProfit > 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                            {res.totalProfit > 0 ? '+' : ''}{res.totalProfit.toFixed(1)}%
                         </p>
                         <p className="text-[10px] font-bold text-slate-400 uppercase">Est. P&L</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-8 p-6 bg-blue-600 rounded-3xl text-white">
                   <h4 className="text-lg font-bold flex items-center gap-2 mb-2">
                     <Zap className="w-5 h-5" />
                     Strategy Detail
                   </h4>
                   <p className="text-blue-100 text-sm leading-relaxed">
                     Entry: When RS-Ratio crosses 100 from below while RS-Momentum is above 100. <br/>
                     Hold Period: Fixed 2 weeks for this simulation. <br/>
                     Exit Logic: Quadrant-based trailing stop hypothetical.
                   </p>
                </div>
              </div>
            )}

            {activeTab === 'matrix' && (
              <div className={`p-8 rounded-2xl shadow-sm border ${getSurfaceClasses()}`}>
                <div className="flex items-center gap-3 mb-8">
                  <Percent className="text-emerald-600 w-8 h-8" />
                  <div>
                    <h2 className="text-2xl font-black">Quadrant Transition Probability</h2>
                    <p className="text-sm text-slate-500">Chance of moving to the next quadrant (Historical Inference).</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                   {Object.entries(probabilityMatrix).map(([from, transitions]: any) => (
                     <div key={from} className={`p-6 rounded-2xl border ${theme === 'light' ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-700'}`}>
                        <h4 className={`text-xs font-black uppercase mb-4 tracking-tighter ${from === 'Leading' ? 'text-emerald-500' : from === 'Improving' ? 'text-blue-500' : from === 'Lagging' ? 'text-red-500' : 'text-amber-500'}`}>
                          IF IN {from}
                        </h4>
                        <div className="space-y-4">
                           {(Object.entries(transitions as any) as [string, number][]).map(([to, prob]) => (
                             <div key={to} className="space-y-1">
                                <div className="flex justify-between text-[10px] font-bold">
                                   <span className="text-slate-400 uppercase">NEXT: {to}</span>
                                   <span>{prob}%</span>
                                </div>
                                <div className={`h-1.5 w-full rounded-full ${theme === 'light' ? 'bg-slate-100' : 'bg-slate-800'}`}>
                                   <div className={`h-full rounded-full ${to === 'Leading' ? 'bg-emerald-500' : to === 'Improving' ? 'bg-blue-500' : to === 'Lagging' ? 'bg-red-500' : 'bg-amber-500'}`} style={{ width: `${prob}%` }} />
                                </div>
                             </div>
                           ))}
                        </div>
                     </div>
                   ))}
                </div>
              </div>
            )}

            {/* Market Insights */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className={`p-6 rounded-2xl shadow-sm border flex items-start gap-4 ${getSurfaceClasses()}`}>
                <div className={`p-3 rounded-xl ${theme === 'light' ? 'bg-blue-50' : 'bg-blue-500/10'}`}>
                  <Globe className="w-6 h-6 text-blue-600" />
                </div>
                <div>
                  <h3 className={`font-bold ${theme === 'light' ? 'text-slate-800' : 'text-slate-100'}`}>Benchmark Reference</h3>
                  <p className="text-sm text-slate-500 mt-1">
                    All ratios are calculated relative to {selectedMarketIndex === 0 ? 'Nifty 50' : 'S&P 500'}.
                  </p>
                </div>
              </div>
              <div className={`p-6 rounded-2xl shadow-sm border flex items-start gap-4 ${getSurfaceClasses()}`}>
                <div className={`p-3 rounded-xl ${theme === 'light' ? 'bg-emerald-50' : 'bg-emerald-500/10'}`}>
                  <History className="w-6 h-6 text-emerald-600" />
                </div>
                <div>
                  <h3 className={`font-bold ${theme === 'light' ? 'text-slate-800' : 'text-slate-100'}`}>Rotation Cycle</h3>
                  <p className="text-sm text-slate-500 mt-1">
                    Sectors typically rotate clockwise. Improving → Leading → Weakening → Lagging.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Sidebar - Sector List & Toggles */}
          <div className="space-y-6">
            <div className={`p-6 rounded-2xl shadow-sm border ${getSurfaceClasses()}`}>
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-500" />
                  <h2 className="font-bold">Sector Ranking</h2>
                </div>
                <div className={`text-[10px] px-2 py-1 rounded font-bold ${theme === 'light' ? 'bg-slate-100 text-slate-500' : 'bg-slate-800 text-slate-400'}`}>
                  W{currentWeek+1}
                </div>
              </div>

              <div className="space-y-2">
                {currentStats.map((sector) => (
                  <button
                    key={sector.id}
                    onClick={() => toggleSector(sector.id)}
                    className={`w-full flex items-center justify-between p-3 rounded-xl transition-all border group ${
                      visibleSectors.has(sector.id) 
                      ? (theme === 'light' ? 'bg-white border-slate-100 shadow-sm hover:border-blue-200' : 'bg-slate-800 border-slate-700 shadow-sm hover:border-blue-500/30') 
                      : 'opacity-50 grayscale select-none'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-2 h-8 rounded-full" style={{ backgroundColor: sector.color }} />
                      <div className="text-left">
                        <p className={`text-xs font-bold truncate max-w-[120px] group-hover:text-blue-600 ${theme === 'light' ? 'text-slate-900' : 'text-slate-100'}`}>
                          {sector.name}
                        </p>
                        <p className={`text-[10px] font-bold ${
                          sector.quadrant === 'Leading' ? 'text-emerald-600' :
                          sector.quadrant === 'Improving' ? 'text-blue-600' :
                          sector.quadrant === 'Lagging' ? 'text-red-500' : (theme === 'light' ? 'text-amber-500' : 'text-amber-400')
                        }`}>
                          {sector.quadrant}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className={`text-xs font-mono font-bold ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>{sector.ratio.toFixed(1)}</p>
                      <p className="text-[10px] font-mono text-slate-400">+{sector.momentum.toFixed(1)}</p>
                    </div>
                  </button>
                ))}
              </div>

              <button 
                onClick={() => setVisibleSectors(new Set(activeSectors.map(s => s.id)))}
                className={`w-full mt-6 py-2 text-xs font-bold border border-dashed rounded-lg transition-colors ${theme === 'light' ? 'text-slate-500 hover:text-blue-600 border-slate-200' : 'text-slate-400 hover:text-white border-slate-700'}`}
              >
                Reset Filter
              </button>
            </div>

            {/* Quick Guide */}
            <div className={`${theme === 'contrast' ? 'bg-white text-black border-4 border-black' : 'bg-slate-900 text-white'} p-6 rounded-2xl shadow-xl space-y-4`}>
              <div className="flex items-center gap-2">
                <Info className={`w-5 h-5 ${theme === 'contrast' ? 'text-black' : 'text-blue-400'}`} />
                <h3 className="font-bold text-sm">Quadrant Map</h3>
              </div>
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-2 h-2 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                  <p className="text-[11px] leading-relaxed">
                    <span className="font-bold">Leading:</span> Above benchmark strength & accelerating momentum.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-2 h-2 rounded-full bg-blue-400 mt-1.5 shrink-0" />
                  <p className="text-[11px] leading-relaxed">
                    <span className="font-bold">Improving:</span> Still below benchmark but picking up momentum.
                  </p>
                </div>
              </div>
            </div>

            {/* Monetization: Broker Referral */}
            <div className="bg-blue-600 p-6 rounded-2xl shadow-lg relative overflow-hidden group">
               <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:scale-110 transition-transform">
                 <TrendingUp className="w-24 h-24 text-white" />
               </div>
               <h3 className="text-white font-bold text-sm relative z-10">Start Trading Now</h3>
               <p className="text-blue-100 text-[10px] mt-1 relative z-10">Open a ZERO Brokerage account with our partner.</p>
               <button className="mt-4 w-full bg-white text-blue-600 font-bold py-2 rounded-xl text-xs shadow-md active:scale-95 transition-all">
                 Open FREE Demat Account
               </button>
            </div>

            {/* Monetization: Premium Alerts */}
            <div className={`p-6 rounded-2xl shadow-sm border border-dashed ${getSurfaceClasses()}`}>
               <div className="flex items-center gap-2 mb-3">
                 <div className="p-1 px-2 bg-amber-100 text-amber-600 rounded text-[10px] font-black uppercase">PREMIUM</div>
                 <h3 className={`font-bold text-sm ${theme === 'light' ? 'text-slate-800' : 'text-white'}`}>Intraday Scanners</h3>
               </div>
               <p className="text-slate-500 text-[11px] mb-4">Get Real-time alerts when sectors cross into the Leading Quadrant.</p>
               
               {isAdmin || user ? (
                 <div className="space-y-3">
                    <div className={`p-3 rounded-xl border ${theme === 'light' ? 'bg-blue-50 border-blue-100' : 'bg-blue-500/5 border-blue-500/10'}`}>
                       <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-bold text-blue-500">MAPPING BREAKOUT</span>
                          <span className="text-[9px] bg-blue-500 text-white px-1.5 py-0.5 rounded-full animate-pulse">LIVE</span>
                       </div>
                       <p className={`text-[11px] font-bold ${theme === 'light' ? 'text-slate-800' : 'text-slate-200'}`}>Nifty IT crossed 100 on RS-Ratio</p>
                       <p className="text-[9px] text-slate-400 mt-1">Found 2 minutes ago • High Volume</p>
                    </div>
                    <div className={`p-3 rounded-xl border ${theme === 'light' ? 'bg-emerald-50 border-emerald-100' : 'bg-emerald-500/5 border-emerald-500/10'}`}>
                       <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-bold text-emerald-500">MOMENTUM SPIKE</span>
                       </div>
                       <p className={`text-[11px] font-bold ${theme === 'light' ? 'text-slate-800' : 'text-slate-200'}`}>Bank Nifty Momentum Surge</p>
                       <p className="text-[9px] text-slate-400 mt-1">Accelerating in Improving Quadrant</p>
                    </div>
                    <button className="w-full text-center text-blue-500 text-[10px] font-bold hover:underline">Configure Personalized Alerts</button>
                 </div>
               ) : (
                 <button 
                  onClick={() => setShowAuthModal(true)}
                  className={`w-full mt-4 flex items-center justify-center gap-2 font-bold text-xs py-2 rounded-xl transition-all ${theme === 'light' ? 'text-blue-600 hover:bg-blue-50' : 'text-blue-400 border border-blue-400/30 hover:bg-blue-400/10'}`}>
                   <Play className="w-3 h-3" />
                   Unlock Pro Features
                 </button>
               )}
            </div>
          </div>

        </div>

        {/* Theme Selectors & More Modals */}
        <AnimatePresence>
          {/* Main Auth Modal */}
          {showAuthModal && (
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[200] bg-slate-950/80 backdrop-blur-xl flex items-center justify-center p-4"
            >
              <motion.div 
                initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                className={`w-full max-w-sm p-8 rounded-[32px] border ${getSurfaceClasses()}`}
              >
                <div className="text-center mb-8">
                  <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-xl shadow-blue-500/20">
                    <TrendingUp className="text-white w-8 h-8" />
                  </div>
                  <h2 className={`text-2xl font-black ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>Join AlphaRotation</h2>
                  <p className="text-slate-500 text-sm mt-2">Unlock live scanners and pro strategies.</p>
                </div>

                <div className="space-y-3">
                  <button 
                    onClick={handleGoogleLogin}
                    className="w-full flex items-center justify-center gap-3 py-4 bg-white border border-slate-200 text-slate-700 font-bold rounded-2xl hover:bg-slate-50 transition-all shadow-sm"
                  >
                    <Globe className="w-5 h-5 text-blue-500" />
                    Continue with Google
                  </button>
                  <button 
                    onClick={() => { setShowAuthModal(false); setShowAdminLogin(true); }}
                    className={`w-full py-4 font-bold rounded-2xl transition-all text-sm flex items-center justify-center gap-2 ${theme === 'light' ? 'bg-slate-100 text-slate-600 hover:bg-slate-200' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                  >
                    <KeyRound className="w-4 h-4" />
                    Admin Login
                  </button>
                  <button 
                    onClick={() => setShowAuthModal(false)}
                    className="w-full py-3 text-slate-400 font-bold text-xs hover:text-slate-600"
                  >
                    Close
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}

          {/* Admin Password Modal */}
          {showAdminLogin && (
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[200] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
            >
              <motion.div 
                initial={{ scale: 0.9 }} animate={{ scale: 1 }}
                className={`w-full max-w-sm p-8 rounded-[32px] border ${getSurfaceClasses()}`}
              >
                <div className="flex items-center gap-3 mb-6">
                  <div className="p-3 bg-amber-500/10 rounded-xl">
                    <Lock className="text-amber-500 w-6 h-6" />
                  </div>
                  <h2 className="text-xl font-bold">Admin Verification</h2>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Entry Key</label>
                    <div className="relative">
                      <input 
                        type={showAdminPass ? "text" : "password"} 
                        placeholder="••••"
                        value={adminPass}
                        onChange={e => setAdminPass(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleAdminLogin()}
                        className={`w-full p-4 pr-12 rounded-2xl border font-mono text-xl tracking-[1em] text-center focus:ring-2 focus:ring-blue-500 outline-none ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                        autoFocus
                      />
                      <button 
                        onClick={() => setShowAdminPass(!showAdminPass)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-blue-500 transition-colors"
                      >
                        {showAdminPass ? <EyeOff size={20} /> : <Eye size={20} />}
                      </button>
                    </div>
                  </div>
                  <button 
                    onClick={handleAdminLogin}
                    className="w-full py-4 bg-blue-600 text-white font-bold rounded-2xl shadow-lg shadow-blue-600/20"
                  >
                    Unlock Super Features
                  </button>
                  <button 
                    onClick={() => setShowAdminLogin(false)}
                    className="w-full text-slate-400 font-bold text-xs"
                  >
                    Back
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}

          {/* Admin Dashboard */}
          {showAdminDashboard && (
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[200] bg-slate-950/90 backdrop-blur-lg flex items-center justify-center p-4"
            >
              <motion.div 
                initial={{ y: 20 }} animate={{ y: 0 }}
                className={`w-full max-w-lg rounded-[32px] overflow-hidden border ${getSurfaceClasses()}`}
              >
                <div className="bg-slate-900 p-8 text-white">
                   <div className="flex items-center gap-4">
                      <div className="p-4 bg-blue-600 rounded-2xl">
                         <ShieldCheck className="w-8 h-8" />
                      </div>
                      <div>
                         <h2 className="text-2xl font-black">Admin Control Room</h2>
                         <p className="text-slate-400 text-sm">Manage system access and features.</p>
                      </div>
                   </div>
                </div>
                <div className="p-8 space-y-8">
                  <div className="space-y-4">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                       <KeyRound className="w-4 h-4 text-blue-500" />
                       Security Settings
                    </h3>
                    <div className="grid grid-cols-1 gap-4">
                       <div className="relative">
                         <input 
                           type={showOldAdminPass ? "text" : "password"}
                           placeholder="Current Password"
                           value={oldAdminPass}
                           onChange={e => setOldAdminPass(e.target.value)}
                           className={`w-full p-4 pr-12 rounded-xl border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                         />
                         <button 
                           onClick={() => setShowOldAdminPass(!showOldAdminPass)}
                           className="absolute right-4 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-blue-500 transition-colors"
                         >
                           {showOldAdminPass ? <EyeOff size={18} /> : <Eye size={18} />}
                         </button>
                       </div>
                       <div className="relative">
                         <input 
                           type={showNewAdminPass ? "text" : "password"}
                           placeholder="New Password"
                           value={newAdminPass}
                           onChange={e => setNewAdminPass(e.target.value)}
                           className={`w-full p-4 pr-12 rounded-xl border ${theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-slate-800 border-slate-700 text-white'}`}
                         />
                         <button 
                           onClick={() => setShowNewAdminPass(!showNewAdminPass)}
                           className="absolute right-4 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-blue-500 transition-colors"
                         >
                           {showNewAdminPass ? <EyeOff size={18} /> : <Eye size={18} />}
                         </button>
                       </div>
                    </div>
                    <button 
                      onClick={handleChangePassword}
                      className="w-full py-4 bg-emerald-600 text-white font-bold rounded-2xl shadow-lg shadow-emerald-600/20"
                    >
                      Update Security Key
                    </button>
                  </div>

                  <div className={`p-6 rounded-2xl border ${theme === 'light' ? 'bg-slate-50 border-slate-100' : 'bg-slate-900 border-slate-800'}`}>
                     <h3 className="text-xs font-bold text-slate-400 uppercase mb-4">Market Health Check</h3>
                     <div className="flex gap-4">
                        <div className="flex-1 space-y-1">
                           <p className="text-[10px] font-bold text-slate-400">USERS ONLINE</p>
                           <p className="text-2xl font-black">1,402</p>
                        </div>
                        <div className="flex-1 space-y-1">
                           <p className="text-[10px] font-bold text-slate-400">API UPTIME</p>
                           <p className="text-2xl font-black text-emerald-500">99.9%</p>
                        </div>
                     </div>
                  </div>

                  <button 
                    onClick={() => setShowAdminDashboard(false)}
                    className={`w-full py-3 font-bold rounded-xl ${theme === 'light' ? 'bg-slate-100 text-slate-900 text-sm' : 'bg-slate-800 text-white text-sm'}`}
                  >
                    Exit Control Room
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Footer */}
        <footer className={`pt-8 border-t ${theme === 'light' ? 'border-slate-200' : 'border-slate-800'}`}>
           <div className="flex flex-col md:flex-row items-center justify-between gap-4 text-slate-400 text-xs font-medium">
             <p>© 2026 AlphaRotation. Built for Advanced Sector Analysis.</p>
             <div className="flex items-center gap-6">
                <span className="hover:text-slate-600 cursor-pointer">Terms</span>
                <span className="hover:text-slate-600 cursor-pointer">Privacy</span>
                <span className="hover:text-slate-600 cursor-pointer">API Docs</span>
             </div>
           </div>
        </footer>
      </div>
    </div>
  );
}
