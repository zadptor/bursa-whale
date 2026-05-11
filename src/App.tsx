import { useState, useEffect, useRef } from "react";
import { GoogleGenAI, Type } from "@google/genai";
import { 
  TrendingUp, 
  ShieldAlert, 
  Zap, 
  Terminal as TerminalIcon, 
  Activity, 
  Search,
  Bell,
  Settings,
  Menu,
  ChevronRight,
  User,
  ArrowUpRight,
  ArrowDownRight,
  AlertTriangle,
  Info
} from "lucide-react";
import { motion } from "motion/react";
import { Chart } from "@/components/Chart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Separator } from "@/components/ui/Separator";
import { Toaster, toast } from "sonner";
import { 
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/Dialog";
import { AgentSettingsDialog, AgentConfig } from "@/components/AgentSettingsDialog";
import { AgentPanel } from "@/components/AgentPanel";
import { TradePanel } from "@/components/TradePanel";
import { ConfirmOrderDialog } from "@/components/ConfirmOrderDialog";
import { calculateFees } from "@/lib/tradeUtils";
import { useAgent } from "@/hooks/useAgent";
import { WhaleAlert, MarketData, StockQuote, PortfolioPosition } from "./types";

const latestRSI = (data: MarketData[], period = 14) => {
  if (data.length <= period) return null;

  let gainSum = 0;
  let lossSum = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = data[index].close - data[index - 1].close;
    if (change >= 0) gainSum += change;
    else lossSum -= change;
  }

  let averageGain = gainSum / period;
  let averageLoss = lossSum / period;
  for (let index = period + 1; index < data.length; index += 1) {
    const change = data[index].close - data[index - 1].close;
    const gain = Math.max(change, 0);
    const loss = Math.max(-change, 0);
    averageGain = ((averageGain * (period - 1)) + gain) / period;
    averageLoss = ((averageLoss * (period - 1)) + loss) / period;
  }

  return averageLoss === 0 ? 100 : 100 - (100 / (1 + averageGain / averageLoss));
};

export default function App() {
  const [whaleAlerts, setWhaleAlerts] = useState<WhaleAlert[]>([]);
  const [activeSymbol, setActiveSymbol] = useState("");

  const [activeTimeframe, setActiveTimeframe] = useState("D");
  const [showRSI, setShowRSI] = useState(true);
  const [chartData, setChartData] = useState<MarketData[]>([]);
  const [lastChartUpdate, setLastChartUpdate] = useState<MarketData | undefined>(undefined);
  const [stocks, setStocks] = useState<StockQuote[]>([]);
  const [tradeType, setTradeType] = useState<"BUY" | "SELL">("BUY");
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT">("MARKET");
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [orderLogs, setOrderLogs] = useState<any[]>([]);
  const [balance, setBalance] = useState(0);
  const [portfolio, setPortfolio] = useState<Record<string, number>>({});
  const [positions, setPositions] = useState<PortfolioPosition[]>([]);
  const [marketSearch, setMarketSearch] = useState("");
  const selectedStock = stocks.find((stock) => stock.futuCode === activeSymbol);
  const selectedPrice = selectedStock?.currentPrice || parseFloat(price) || 0;
  const priceChange = selectedStock?.prevClose && selectedPrice
    ? selectedPrice - selectedStock.prevClose
    : 0;
  const priceChangePercent = selectedStock?.prevClose && selectedPrice
    ? (priceChange / selectedStock.prevClose) * 100
    : 0;
  const rsiValue = latestRSI(chartData);

  const [isAgentSettingsOpen, setIsAgentSettingsOpen] = useState(false);
  const [agentConfig, setAgentConfig] = useState<AgentConfig>({
    persona: "You are an AI stock trader for Bursa Malaysia. Use the currently selected stock and OpenD-synced market/account data. Keep answers brief.",
    provider: "gemini",
    allowBuy: true,
    allowSell: true
  });

  const {
    chatHistory,
    chatInput,
    setChatInput,
    isAgentTyping,
    chatScrollRef,
    handleAgentSubmit
  } = useAgent(
    agentConfig,
    balance,
    portfolio,
    activeSymbol,
    price,
    setBalance,
    setPortfolio,
    setOrderLogs
  );

  const feesDetails = calculateFees(quantity, price);

  const validateOrder = () => {
    const qty = parseInt(quantity);
    const prc = parseFloat(price);

    if (isNaN(qty) || qty <= 0) {
      toast.error("Invalid quantity. Must be at least 1 lot.");
      return false;
    }
    if (isNaN(prc) || prc <= 0) {
      toast.error("Invalid price.");
      return false;
    }

    if (tradeType === "SELL") {
      const unitsNeeded = qty * 100;
      const currentHolding = (portfolio[activeSymbol] || 0) as number;
      if (currentHolding < unitsNeeded) {
        toast.error(`Insufficient holdings for ${activeSymbol}`, {
          description: `You have ${currentHolding} units, but trying to sell ${unitsNeeded} units.`
        });
        return false;
      }
    }

    return true;
  };

  const triggerOrder = () => {
    if (!validateOrder()) return;
    
    // Significant order threshold: RM 10k
    if (feesDetails.value > 10000) {
      setIsConfirmOpen(true);
    } else {
      handlePlaceOrder();
    }
  };

  const handlePlaceOrder = async () => {
    setIsConfirmOpen(false);
    const promise = fetch('/api/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol: activeSymbol,
        type: tradeType,
        quantity: parseInt(quantity) * 100,
        price: parseFloat(price)
      })
    }).then(async (res) => {
      const result = await res.json();
      if (result.success) {
        setOrderLogs(prev => [result.order, ...prev]);
        if (result.balance !== undefined) setBalance(result.balance);
        if (result.portfolio) setPortfolio(result.portfolio);
        return result.order;
      }
      throw new Error(result.error || "Order failed");
    });

    toast.promise(promise, {
      loading: `Executing ${tradeType} for ${activeSymbol}...`,
      success: (data) => `Order ${data.id} executed successfully.`,
      error: (err) => `Execution Error: ${err.message}`
    });
  };

  useEffect(() => {
    if (!activeSymbol) return;

    const fetchHistory = async () => {
      try {
        const response = await fetch(`/api/history?symbol=${encodeURIComponent(activeSymbol)}&timeframe=${encodeURIComponent(activeTimeframe)}`);
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "History request failed");
        const candles = payload.data || [];
        setChartData(candles);
        setLastChartUpdate(undefined);
        const currentPrice = candles[candles.length - 1]?.close || selectedStock?.currentPrice;
        if (currentPrice) setPrice(currentPrice.toFixed(3));
      } catch (error: any) {
        setChartData([]);
        setLastChartUpdate(undefined);
        toast.error("Chart history unavailable", { description: error.message });
      }
    };

    fetchHistory();
  }, [activeTimeframe, activeSymbol, selectedStock?.currentPrice]);

  useEffect(() => {
    if (!activeSymbol) return;

    // --- Real-Time Market Stream ---
    const eventSource = new EventSource('/api/market-stream');
    
    eventSource.onopen = () => {
      console.log("[MarketStream] Connection established");
    };

    eventSource.onerror = (err) => {
      console.error("[MarketStream] Connection error:", err);
      toast.error("Market stream disconnected", {
        description: "Attempting to reconnect...",
        id: "stream-error"
      });
    };

    eventSource.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === "QUOTE" && data.symbol === activeSymbol) {
        setPrice(data.price.toFixed(3));
        
        // Real-time chart update: update the last bar with incoming feed
        setChartData(prev => {
          if (prev.length === 0) return prev;
          const updated = [...prev];
          const lastIndex = updated.length - 1;
          const lastBar = { ...updated[lastIndex] };
          
          lastBar.close = data.price;
          if (data.price > lastBar.high) lastBar.high = data.price;
          if (data.price < lastBar.low) lastBar.low = data.price;
          (lastBar as any).volume = data.volume;
          
          updated[lastIndex] = lastBar;
          
          // Set lastChartUpdate for lightweight-charts .update() performance
          setLastChartUpdate(lastBar);
          
          return updated;
        });
      }
    };

    return () => {
      eventSource.close();
    };
  }, [activeSymbol]);

  useEffect(() => {
    const fetchWhaleAlerts = async () => {
      try {
        const response = await fetch('/api/whale-alerts');
        const data = await response.json();
        if (data.length > 0) {
          setWhaleAlerts(data);
        }
      } catch (error) {
        console.error('Failed to fetch whale alerts:', error);
      }
    };

    const fetchStocks = async () => {
      try {
        const response = await fetch('/api/stocks');
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Stock sync failed");
        setStocks(data);
        if (!activeSymbol && data.length > 0) {
          const firstPricedStock = data.find((stock: StockQuote) => stock.currentPrice && stock.currentPrice > 0) || data[0];
          setActiveSymbol(firstPricedStock.futuCode);
          if (firstPricedStock.currentPrice) setPrice(firstPricedStock.currentPrice.toFixed(3));
        }
      } catch (error) {
        console.error('Failed to fetch stocks:', error);
        toast.error("Stock Sync Failed", { description: "Could not retrieve Bursa stocks from OpenD" });
      }
    };

    const fetchOrders = async () => {
      try {
        const response = await fetch('/api/orders');
        const data = await response.json();
        setOrderLogs(data);
      } catch (error) {
        console.error('Failed to fetch orders:', error);
      }
    };

    const fetchAccount = async () => {
      try {
        const response = await fetch('/api/account');
        const data = await response.json();
        setBalance(data.balance);
        setPortfolio(data.portfolio);
        setPositions(data.positions || []);
      } catch (error) {
        console.error('Failed to fetch account:', error);
        toast.error("Accounting Sync Failed", { description: "Could not retrieve balance" });
      }
    };

    fetchWhaleAlerts();
    fetchStocks();
    fetchOrders();
    fetchAccount();
    const alertInterval = setInterval(fetchWhaleAlerts, 10000); 
    const stockInterval = setInterval(fetchStocks, 60000); 
    const orderInterval = setInterval(fetchOrders, 5000);
    const accountInterval = setInterval(fetchAccount, 10000);

    return () => {
      clearInterval(alertInterval);
      clearInterval(stockInterval);
      clearInterval(orderInterval);
      clearInterval(accountInterval);
    };
  }, []);

  return (
    <div className="h-screen flex flex-col bg-[#0d1117] text-[#c9d1d9] font-sans overflow-hidden border border-[#30363d] selection:bg-[#2ea04333]">
      <Toaster theme="dark" position="bottom-right" />
      
      {/* Windows Native Style Title Bar */}
      <div className="h-10 flex items-center justify-between px-4 bg-[#161b22] border-b border-[#30363d] select-none shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 bg-[#2ea043] rounded-full flex items-center justify-center text-[10px] font-bold text-white shadow-lg shadow-emerald-500/20">BW</div>
          <span className="text-sm font-semibold tracking-tight text-[#f0f6fc]">
            BursaWhale <span className="text-[#8b949e] font-normal px-2">|</span> 
            <span className="text-[#2ea043] font-mono text-[11px] font-bold">v0.1.2-alpha</span>
          </span>
        </div>
        <div className="flex gap-8 items-center h-full">
          <div className="hidden lg:flex gap-4 text-[10px] font-mono uppercase text-[#8b949e]">
            <div className="flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors" onClick={() => setIsAgentSettingsOpen(true)}>
              <Settings className="w-3 h-3" /> SETTINGS
            </div>
            <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[#2ea043] animate-pulse"></span> EXPRESS SERVER CONNECTED</div>
            <div className="flex items-center gap-1.5">LATENCY: <span className="text-white font-bold">4ms</span></div>
          </div>
          <div className="flex items-center h-full">
            <div className="px-4 hover:bg-[#30363d] h-full flex items-center transition-colors cursor-pointer">
              <div className="w-3 h-px bg-current"></div>
            </div>
            <div className="px-4 hover:bg-[#30363d] h-full flex items-center transition-colors cursor-pointer">
              <div className="w-3 h-3 border border-current"></div>
            </div>
            <div className="px-4 hover:bg-[#f85149] h-full flex items-center transition-colors cursor-pointer group">
              <span className="text-lg group-hover:text-white">×</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Dashboard Area */}
      <div className="flex flex-1 overflow-hidden">
        
        {/* Left Sidebar: Whale Watcher & Market List */}
        <aside className="w-72 border-r border-[#30363d] flex flex-col bg-[#0d1117] shrink-0">
          <Tabs defaultValue="whales" className="flex-1 flex flex-col">
            <div className="p-2 border-b border-[#30363d] bg-[#161b22]">
              <TabsList className="w-full bg-[#0d1117] border border-[#30363d]">
                <TabsTrigger value="whales" className="flex-1 text-[9px] font-bold uppercase tracking-wider h-7">Whales</TabsTrigger>
                <TabsTrigger value="portfolio" className="flex-1 text-[9px] font-bold uppercase tracking-wider h-7">Portfolio</TabsTrigger>
                <TabsTrigger value="market" className="flex-1 text-[9px] font-bold uppercase tracking-wider h-7">Bursa</TabsTrigger>
              </TabsList>
            </div>
            
            <TabsContent value="whales" className="flex-1 overflow-hidden data-[state=inactive]:hidden flex flex-col mt-0">
              <ScrollArea className="flex-1">
                <div className="p-2 space-y-1">
                  {whaleAlerts.map((alert) => (
                    <div key={alert.id} className="p-3 bg-[#161b22] border border-[#30363d] rounded hover:border-[#8b949e] transition-colors cursor-pointer group">
                      <div className="flex justify-between text-[11px] font-mono mb-1">
                        <span className="text-[#f0f6fc] font-bold group-hover:text-[#2ea043] transition-colors">{alert.symbol}</span>
                        <span className={alert.type === 'FORM_29B_ACQUISITION' ? 'text-[#2ea043]' : 'text-[#f85149]'}>
                          {alert.type === 'FORM_29B_ACQUISITION' ? '+' : '-'}{alert.volume}
                        </span>
                      </div>
                      <div className="text-[9px] text-[#8b949e] uppercase truncate">{alert.entity}</div>
                      <div className="mt-2 text-[8px] text-[#8b949e]/50 font-mono">{new Date(alert.timestamp).toLocaleTimeString()}</div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent value="portfolio" className="flex-1 overflow-hidden data-[state=inactive]:hidden flex flex-col mt-0">
              <ScrollArea className="flex-1">
                <div className="p-2 space-y-1">
                  <div className="p-3 mb-2 bg-[#161b22] border border-[#30363d] rounded shadow-inner shadow-black/40">
                    <div className="text-[9px] text-[#8b949e] uppercase font-bold mb-1 tracking-widest">Available Balance</div>
                    <div className="text-xl font-mono font-bold text-[#f0f6fc]">
                      RM {balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  
                  <div className="px-2 py-1 text-[9px] font-bold text-[#8b949e] uppercase tracking-wider">Active Positions</div>
                  {positions.filter((position) => position.quantity > 0).map((position) => (
                    <div key={position.symbol} className="p-3 bg-[#161b22] border border-[#30363d] rounded flex justify-between items-center group hover:border-[#8b949e] transition-colors cursor-pointer" onClick={() => setActiveSymbol(position.symbol)}>
                      <div>
                        <div className="text-[11px] font-mono font-bold text-[#f0f6fc] group-hover:text-[#2ea043] transition-colors">{position.name || position.symbol}</div>
                        <div className="text-[9px] text-[#8b949e]">{position.code} · {position.quantity.toLocaleString()} Units</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-mono font-bold text-emerald-400">
                          RM {(position.marketValue || position.quantity * position.currentPrice).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </div>
                        <div className="text-[8px] text-[#8b949e] uppercase">EST Value</div>
                      </div>
                    </div>
                  ))}
                  {positions.filter((position) => position.quantity > 0).length === 0 && (
                    <div className="p-8 text-center text-[#8b949e] text-[10px] italic bg-[#161b22]/30 rounded border border-dashed border-[#30363d]">
                      No active positions found in account
                    </div>
                  )}
                </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent value="market" className="flex-1 overflow-hidden data-[state=inactive]:hidden flex flex-col mt-0">
              <div className="p-2 border-b border-[#30363d] shrink-0">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#8b949e]" />
                  <Input 
                    value={marketSearch}
                    onChange={(e) => setMarketSearch(e.target.value)}
                    placeholder="Search by name, symbol, or code..." 
                    className="w-full bg-[#161b22] border-[#30363d] h-8 pl-8 text-[10px] focus-visible:ring-1 focus-visible:ring-[#2ea043] focus-visible:border-transparent text-[#f0f6fc]"
                  />
                </div>
              </div>
              <ScrollArea className="flex-1">
                <div className="p-2 space-y-1">
                  {stocks.filter(s => s.code.toLowerCase().includes(marketSearch.toLowerCase()) || s.name?.toLowerCase().includes(marketSearch.toLowerCase()) || s.futuCode.toLowerCase().includes(marketSearch.toLowerCase())).map((stock) => (
                    <div 
                      key={stock.code} 
                      onClick={() => {
                        setActiveSymbol(stock.futuCode);
                        if (stock.currentPrice) setPrice(stock.currentPrice.toFixed(3));
                      }}
                      className={`p-3 border rounded transition-colors cursor-pointer group flex justify-between items-center ${activeSymbol === stock.futuCode ? 'bg-[#161b22] border-[#2ea043]' : 'bg-[#161b22] border-[#30363d] hover:border-[#8b949e]'}`}
                    >
                      <div className="flex flex-col">
                        <span className="text-[11px] font-mono font-bold text-[#f0f6fc] group-hover:text-[#2ea043]">{stock.name}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] text-[#8b949e]">{stock.code}</span>
                          {(portfolio[stock.futuCode] || 0) > 0 && (
                            <Badge className="h-3 text-[7px] bg-emerald-500/20 text-emerald-400 border-none px-1">
                              {portfolio[stock.futuCode]} U ({(portfolio[stock.futuCode] as number) / (stock.lotSize || 100)} LOTS)
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] font-mono text-[#f0f6fc]">
                          {stock.currentPrice ? `RM ${stock.currentPrice.toFixed(3)}` : "--"}
                        </div>
                        <ArrowUpRight className="w-3 h-3 text-[#2ea043] opacity-0 group-hover:opacity-100 transition-opacity ml-auto mt-1" />
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </TabsContent>
          </Tabs>

          <div className="p-4 border-t border-[#30363d] bg-[#161b22]">
            <div className="text-[9px] text-[#8b949e] mb-1 uppercase tracking-tighter italic">Source: Futu OpenD Gateway</div>
            <div className="flex gap-2 items-center text-[10px] text-[#2ea043] font-bold">
              <div className="w-1.5 h-1.5 rounded-full bg-[#2ea043] animate-pulse"></div> REAL-TIME STREAM ACTIVE
            </div>
          </div>
        </aside>

        {/* Center Content: Chart & Logs */}
        <div className="flex-1 flex flex-col bg-[#0d1117] overflow-hidden">
          {/* Chart Header */}
          <div className="h-14 border-b border-[#30363d] px-6 flex items-center justify-between shrink-0">
            <div className="flex items-baseline gap-4">
              <h1 className="text-lg font-bold text-[#f0f6fc] tracking-tight">{selectedStock?.name || activeSymbol || "No stock selected"}</h1>
              {activeSymbol && <span className="text-[10px] font-mono text-[#8b949e]">{activeSymbol}</span>}
              <span className="text-xl font-mono font-bold text-[#2ea043]">{selectedPrice ? selectedPrice.toFixed(3) : "--"}</span>
              <Badge variant="outline" className="text-[10px] font-mono text-[#2ea043] bg-[#2ea04311] border-[#2ea04333] px-2 py-0.5">
                {priceChange >= 0 ? "+" : ""}{priceChange.toFixed(3)} ({priceChangePercent.toFixed(2)}%)
              </Badge>
            </div>
            <div className="flex gap-1.5">
              {['1m', '5m', '15m', '1h', 'D', 'W', 'M', 'Y'].map((tf) => (
                <button 
                  key={tf}
                  onClick={() => setActiveTimeframe(tf)}
                  className={`px-3 py-1 bg-[#21262d] border border-[#30363d] rounded text-[10px] font-bold hover:bg-[#30363d] transition-colors ${tf === activeTimeframe ? 'text-[#2ea043] border-[#2ea043] bg-[#161b22]' : 'text-[#8b949e]'}`}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>

          {/* Main Chart Area */}
          <div className="flex-1 relative p-4 bg-gradient-to-b from-[#0d1117] to-[#10141b]">
             <Chart data={chartData} lastUpdate={lastChartUpdate} showRSI={showRSI} />
             <div 
               className={`absolute top-8 left-8 p-3 bg-[#0d1117aa] border border-[#30363d] rounded backdrop-blur-md z-10 cursor-pointer hover:border-[#8b949e] transition-all ${!showRSI && 'opacity-30'}`}
               onClick={() => setShowRSI(!showRSI)}
             >
               <div className="text-[9px] font-bold text-[#8b949e] mb-0.5 uppercase tracking-widest flex items-center gap-1.5">
                 RSI (14) {showRSI ? <Activity className="w-2 h-2 text-[#2ea043]" /> : <Search className="w-2 h-2 text-[#8b949e]" />}
               </div>
               <div className={`text-xs font-mono font-bold ${showRSI ? 'text-[#2ea043]' : 'text-[#8b949e]'}`}>
                 {showRSI ? (rsiValue === null ? '--' : rsiValue.toFixed(2)) : 'OFF'}
               </div>
             </div>
          </div>

          {/* Bottom Center: Execution Logs & Fee Estimator */}
          <div className="h-44 border-t border-[#30363d] bg-[#0d1117] flex shrink-0">
            <div className="flex-1 border-r border-[#30363d] flex flex-col">
              <div className="p-2 border-b border-[#30363d] bg-[#161b22]/50 flex items-center justify-between">
                <h3 className="text-[9px] font-bold text-[#8b949e] uppercase tracking-wider">Execution Logs</h3>
                <span className="text-[8px] font-mono text-[#8b949e]">NODES: 3 ACTIVE</span>
              </div>
              <ScrollArea className="flex-1 p-3">
                <div className="font-mono text-[9px] space-y-1">
                  {orderLogs.length === 0 && <div className="text-[#8b949e] italic">No orders executed in this session.</div>}
                  {orderLogs.map((log) => (
                    <div key={log.id} className="text-[#2ea043] flex gap-2">
                      <span className="text-[#8b949e]/50">[{new Date(log.timestamp).toLocaleTimeString()}]</span> 
                      <span className="font-bold">ORDER EXECUTED:</span> 
                      <span className={log.type === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}>{log.type}</span> 
                      {log.quantity} {log.symbol} @ {log.price}
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>
            <div className="w-56 p-4 bg-[#161b22]/30">
              <h3 className="text-[9px] font-bold text-[#8b949e] uppercase mb-4 tracking-widest flex items-center gap-1.5">
                Fee Estimator <Info className="w-2.5 h-2.5 opacity-50" />
              </h3>
              <div className="space-y-1.5">
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-[#8b949e]">VALUE</span>
                  <span className="text-[#f0f6fc]">RM {feesDetails.value.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-[#8b949e]">COMMISSION (0.03%)</span>
                  <span className="text-[#f0f6fc]">RM {feesDetails.commission.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-[#8b949e]">PLATFORM FEE</span>
                  <span className="text-[#f0f6fc]">RM {feesDetails.platform.toFixed(2)}</span>
                </div>
                <Separator className="bg-[#30363d] my-2" />
                <div className="flex justify-between text-[11px] font-bold font-mono">
                  <span className="text-[#8b949e]">TOTAL FLOW</span>
                  <span className={`text-lg ${tradeType === 'BUY' ? (balance < (feesDetails.value + feesDetails.total) ? 'text-rose-500' : 'text-[#2ea043]') : 'text-[#f85149]'}`}>
                    RM {(feesDetails.value + (tradeType === 'BUY' ? feesDetails.total : -feesDetails.total)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
                {tradeType === 'BUY' && balance < (feesDetails.value + feesDetails.total) && (
                  <div className="text-[8px] text-rose-500 font-bold mt-1 animate-pulse">
                    ⚠ INSUFFICIENT BALANCE
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Sidebar: Trade & Agent Panel */}
        <aside className="w-80 border-l border-[#30363d] flex flex-col bg-[#161b22] shrink-0">
          <Tabs defaultValue="manual" className="flex-1 flex flex-col">
            <div className="p-2 border-b border-[#30363d] bg-[#161b22]">
              <TabsList className="w-full bg-[#0d1117] border border-[#30363d]">
                <TabsTrigger value="manual" className="flex-1 text-[9px] font-bold uppercase tracking-wider h-7">Manual</TabsTrigger>
                <TabsTrigger value="agent" className="flex-1 text-[9px] font-bold uppercase tracking-wider h-7 text-[#ab7df8]">AI Agent</TabsTrigger>
              </TabsList>
            </div>
            
            <TabsContent value="manual" className="flex-1 overflow-hidden data-[state=inactive]:hidden flex flex-col mt-0">
              <ScrollArea className="flex-1">
                <TradePanel
                  tradeType={tradeType}
                  setTradeType={setTradeType}
                  quantity={quantity}
                  setQuantity={setQuantity}
                  orderType={orderType}
                  setOrderType={setOrderType}
                  price={price}
                  setPrice={setPrice}
                  triggerOrder={triggerOrder}
                />
              </ScrollArea>
              
              {/* Bottom Section: Risk & Panic */}
              <div className="p-4 border-t border-[#30363d] bg-[#0d1117]">
                <div className="mb-4">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[9px] font-bold text-[#8b949e] uppercase tracking-wider">Portfolio Delta</span>
                    <span className="text-xs font-mono font-bold text-[#f85149]">-2.4%</span>
                  </div>
                  <div className="h-1.5 bg-[#30363d] rounded-full overflow-hidden">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: '70%' }}
                      className="h-full bg-[#f85149]" 
                    />
                  </div>
                </div>
                <Button className="w-full py-7 bg-[#f85149] hover:bg-[#da3633] text-white rounded font-black text-xs border-2 border-white/5 uppercase tracking-[0.2em] transition-all active:scale-95 shadow-lg shadow-rose-500/10">
                  PANIC SELL ALL
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="agent" className="flex-1 overflow-hidden data-[state=inactive]:hidden flex flex-col mt-0 bg-[#0d1117]">
              <AgentPanel 
                chatScrollRef={chatScrollRef}
                chatHistory={chatHistory}
                isAgentTyping={isAgentTyping}
                chatInput={chatInput}
                setChatInput={setChatInput}
                handleAgentSubmit={handleAgentSubmit}
              />
            </TabsContent>
          </Tabs>
        </aside>
      </div>

      {/* Bottom Status Bar */}
      <footer className="h-6 bg-[#010409] border-t border-[#30363d] flex items-center justify-between px-3 text-[10px] text-[#8b949e] font-mono shrink-0">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
            CLIENT: <span className="text-[#c9d1d9]">MOOMOO_MY_V2</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse"></span>
            ENGINE: <span className="text-[#c9d1d9]">GORO_POOL_ACTIVE(12)</span>
          </div>
        </div>
        <div className="flex gap-6 uppercase tracking-tight text-[9px] font-bold">
          <span>Session: <span className="text-[#c9d1d9]">03:42:12</span></span>
          <span>Market: <span className="text-[#2ea043] animate-pulse">OPEN</span></span>
          <span className="text-[#f0f6fc]">RM {balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
        </div>
      </footer>
      <ConfirmOrderDialog 
        open={isConfirmOpen}
        onOpenChange={setIsConfirmOpen}
        tradeType={tradeType}
        activeSymbol={activeSymbol}
        quantity={quantity}
        price={price}
        feesDetails={feesDetails}
        handlePlaceOrder={handlePlaceOrder}
      />
      
      {/* AI Agent Settings Dialog */}
      <AgentSettingsDialog 
        open={isAgentSettingsOpen} 
        onOpenChange={setIsAgentSettingsOpen} 
        agentConfig={agentConfig} 
        setAgentConfig={setAgentConfig} 
      />
    </div>
  );
}
