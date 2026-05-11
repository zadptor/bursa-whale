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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Toaster, toast } from "sonner";
import { 
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { WhaleAlert, NewsItem, MarketData } from "./types";

const INITIAL_DATA: MarketData[] = [
  { time: '2024-05-01', open: 10.20, high: 10.40, low: 10.15, close: 10.35 },
  { time: '2024-05-02', open: 10.35, high: 10.55, low: 10.30, close: 10.45 },
  { time: '2024-05-03', open: 10.45, high: 10.60, low: 10.40, close: 10.55 },
  { time: '2024-05-04', open: 10.55, high: 10.50, low: 10.35, close: 10.40 },
  { time: '2024-05-05', open: 10.40, high: 10.65, low: 10.40, close: 10.60 },
  { time: '2024-05-06', open: 10.60, high: 10.75, low: 10.55, close: 10.70 },
  { time: '2024-05-07', open: 10.70, high: 10.80, low: 10.65, close: 10.75 },
];

export default function App() {
  const [whaleAlerts, setWhaleAlerts] = useState<WhaleAlert[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [activeSymbol, setActiveSymbol] = useState("MAYBANK.MY");
  
  // Deterministic hash for symbol-based UI variations
  const symbolHash = activeSymbol.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);

  const [activeTimeframe, setActiveTimeframe] = useState("5m");
  const [showRSI, setShowRSI] = useState(true);
  const [chartData, setChartData] = useState<MarketData[]>(INITIAL_DATA);
  const [lastChartUpdate, setLastChartUpdate] = useState<MarketData | undefined>(undefined);
  const [stocks, setStocks] = useState<any[]>([]);
  const [tradeType, setTradeType] = useState<"BUY" | "SELL">("BUY");
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("9.880");
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT">("MARKET");
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [orderLogs, setOrderLogs] = useState<any[]>([]);
  const [balance, setBalance] = useState(0);
  const [portfolio, setPortfolio] = useState<Record<string, number>>({});
  const [marketSearch, setMarketSearch] = useState("");

  const [isAgentSettingsOpen, setIsAgentSettingsOpen] = useState(false);
  const [agentConfig, setAgentConfig] = useState({
    persona: "You are a ruthless stock trader who analyzes momentum and executes trades quickly. Keep answers brief.",
    provider: "gemini",
    allowBuy: true,
    allowSell: true
  });
  const [chatHistory, setChatHistory] = useState<{role: string, text: string}[]>([
    {role: "model", text: "Agent initialized. Ready to execute trades."}
  ]);
  const [chatInput, setChatInput] = useState("");
  const [isAgentTyping, setIsAgentTyping] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatHistory, isAgentTyping]);

  const handleAgentSubmit = async () => {
    if (!chatInput.trim() || isAgentTyping) return;
    const prompt = chatInput.trim();
    setChatInput("");
    setChatHistory(prev => [...prev, {role: 'user', text: prompt}]);
    setIsAgentTyping(true);

    try {
      if (agentConfig.provider === 'gemini') {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        
        const buyFunc = {
          name: "buyStock",
          description: "Buys a specified quantity of a stock symbol at market price.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              symbol: { type: Type.STRING, description: "The stock symbol, e.g. MAYBANK.MY" },
              quantityLots: { type: Type.INTEGER, description: "The quantity in lots to buy (1 lot = 100 units)" }
            },
            required: ["symbol", "quantityLots"]
          }
        };

        const sellFunc = {
          name: "sellStock",
          description: "Sells a specified quantity of a stock symbol you currently hold.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              symbol: { type: Type.STRING, description: "The stock symbol, e.g. MAYBANK.MY" },
              quantityLots: { type: Type.INTEGER, description: "The quantity in lots to sell (1 lot = 100 units)" }
            },
            required: ["symbol", "quantityLots"]
          }
        };

        const executeTrade = async (type: string, symbol: string, qty: number) => {
          return fetch('/api/order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ symbol, type, quantity: qty * 100, price: parseFloat(price) })
          }).then(res => res.json());
        };

        const getAccountFunc = { name: "getAccountStatus", description: "Gets the current available balance (RM) and portfolio holdings.", parameters: { type: Type.OBJECT, properties: {} } };
        const getPriceFunc = { name: "getCurrentPrice", description: "Gets the current active stock price.", parameters: { type: Type.OBJECT, properties: {} } };

        const tools: any[] = [{ functionDeclarations: [getAccountFunc, getPriceFunc] }];
        if (agentConfig.allowBuy) tools[0].functionDeclarations.push(buyFunc);
        if (agentConfig.allowSell) tools[0].functionDeclarations.push(sellFunc);

        const formattedHistory = chatHistory.slice(1).map(msg => ({
          role: msg.role === 'model' ? 'model' : 'user',
          parts: [{text: msg.text}]
        }));
        formattedHistory.push({ role: 'user', parts: [{text: prompt}] });

        const response = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: formattedHistory,
          config: { systemInstruction: agentConfig.persona, tools }
        });

        if (response.functionCalls && response.functionCalls.length > 0) {
          let aiText = "EXECUTING ACTIONS:\n";
          let tradesMade = false;

          for (const call of response.functionCalls) {
            if (call.name === 'getAccountStatus') {
              aiText += `- Checked account. Balance: RM ${balance}. Portfolio Holdings: ${JSON.stringify(portfolio)}\n`;
            } else if (call.name === 'getCurrentPrice') {
              aiText += `- Checked current price for ${activeSymbol}: RM ${price}\n`;
            } else if (call.name === 'buyStock' && agentConfig.allowBuy) {
              const args = call.args as any;
              aiText += `- Executing BUY: ${args.quantityLots} lots of ${args.symbol}...\n`;
              tradesMade = true;
              try {
                const result = await executeTrade('BUY', args.symbol, args.quantityLots);
                if(result.success) {
                  aiText += `  ✅ BUY SUCCESS. Order ID: ${result.order.id}\n`;
                  setOrderLogs(prev => [result.order, ...prev]);
                  if (result.balance !== undefined) setBalance(result.balance);
                  if (result.portfolio) setPortfolio(result.portfolio);
                } else {
                  aiText += `  ❌ BUY FAILED: ${result.error}\n`;
                }
              } catch (e: any) {
                aiText += `  ❌ BUY ERROR: ${e.message}\n`;
              }
            } else if (call.name === 'sellStock' && agentConfig.allowSell) {
              const args = call.args as any;
              aiText += `- Executing SELL: ${args.quantityLots} lots of ${args.symbol}...\n`;
              tradesMade = true;
              try {
                const result = await executeTrade('SELL', args.symbol, args.quantityLots);
                if(result.success) {
                  aiText += `  ✅ SELL SUCCESS. Order ID: ${result.order.id}\n`;
                  setOrderLogs(prev => [result.order, ...prev]);
                  if (result.balance !== undefined) setBalance(result.balance);
                  if (result.portfolio) setPortfolio(result.portfolio);
                } else {
                  aiText += `  ❌ SELL FAILED: ${result.error}\n`;
                }
              } catch (e: any) {
                aiText += `  ❌ SELL ERROR: ${e.message}\n`;
              }
            }
          }
          setChatHistory(prev => [...prev, {role: 'model', text: aiText.trim()}]);
        } else {
          setChatHistory(prev => [...prev, {role: 'model', text: response.text || "Empty response from agent."}]);
        }
      } else {
        setChatHistory(prev => [...prev, {role: 'model', text: `Simulated response from ${agentConfig.provider}. This sandbox requires Gemini to execute actual server calls. Prompt: "${prompt}"`}]);
      }
    } catch (err: any) {
      setChatHistory(prev => [...prev, {role: 'model', text: `API Error: ${err.message}`}]);
    }
    setIsAgentTyping(false);
  };

  const calculateFees = () => {
    const qty = parseFloat(quantity) * 100;
    const prc = parseFloat(price);
    if (isNaN(qty) || isNaN(prc)) return { commission: 0, platform: 0, total: 0, value: 0 };
    
    const value = qty * prc;
    const commission = Math.max(3, value * 0.0003);
    const platform = Math.max(3, value * 0.0003);
    return {
      commission,
      platform,
      total: commission + platform,
      value
    };
  };

  const feesDetails = calculateFees();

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
    // Generate unique data for each symbol for visual feedback
    const multiplier = (symbolHash % 40) / 10 + 0.5; // Scale the base data uniquely per symbol
    
    let baseData = INITIAL_DATA.map(d => ({
      ...d,
      open: parseFloat((d.open * multiplier).toFixed(3)),
      high: parseFloat((d.high * multiplier).toFixed(3)),
      low: parseFloat((d.low * multiplier).toFixed(3)),
      close: parseFloat((d.close * multiplier).toFixed(3)),
    }));

    // Add timeframe specific variations
    if (activeTimeframe === "1m") {
      baseData = baseData.map(d => ({ ...d, close: parseFloat((d.close * 1.002).toFixed(3)) }));
    } else if (activeTimeframe === "15m") {
      baseData = baseData.map(d => ({ ...d, open: parseFloat((d.open * 0.998).toFixed(3)), close: parseFloat((d.close * 0.998).toFixed(3)) }));
    } else if (activeTimeframe === "1h") {
      baseData = baseData.map(d => ({ ...d, high: parseFloat((d.high * 1.01).toFixed(3)) }));
    } else if (activeTimeframe === "D") {
      baseData = baseData.map(d => ({ ...d, close: parseFloat((d.close * 1.05).toFixed(3)) }));
    } else if (activeTimeframe === "W") {
      baseData = baseData.map(d => ({ ...d, close: parseFloat((d.close * 1.12).toFixed(3)) }));
    } else if (activeTimeframe === "M") {
      baseData = baseData.map(d => ({ ...d, close: parseFloat((d.close * 1.25).toFixed(3)) }));
    }

    setChartData(baseData);
    setLastChartUpdate(undefined);
    
    // Update the trade panel price to match the current chart price
    const currentPrice = baseData[baseData.length - 1].close;
    setPrice(currentPrice.toFixed(3));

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

    // Optional: Visual toast for context switch
    toast.info(`Switched view to ${activeSymbol}`, {
      description: `Synced with OpenD market data`,
      duration: 2000,
    });

    return () => {
      eventSource.close();
    };
  }, [activeTimeframe, activeSymbol]);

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
        setStocks(data);
      } catch (error) {
        console.error('Failed to fetch stocks:', error);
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

    // Simulate news updates
    setNews([
      { id: "n1", title: "EPF increases stake in Genting Malaysia", source: "The Star", time: "10m ago", sentiment: "POSITIVE" },
      { id: "n2", title: "CPO prices trend higher amid supply concerns", source: "The Edge", time: "35m ago", sentiment: "POSITIVE" },
      { id: "n3", title: "Tenaga Nasional announces Q1 results", source: "Bernama", time: "1h ago", sentiment: "NEUTRAL" },
    ]);

    return () => {
      clearInterval(alertInterval);
      clearInterval(stockInterval);
      clearInterval(orderInterval);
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
                  {Object.entries(portfolio).filter(([_, qty]) => (qty as number) > 0).map(([symbol, qty]) => (
                    <div key={symbol} className="p-3 bg-[#161b22] border border-[#30363d] rounded flex justify-between items-center group hover:border-[#8b949e] transition-colors cursor-pointer" onClick={() => setActiveSymbol(symbol)}>
                      <div>
                        <div className="text-[11px] font-mono font-bold text-[#f0f6fc] group-hover:text-[#2ea043] transition-colors">{symbol}</div>
                        <div className="text-[9px] text-[#8b949e]">{(qty as number).toLocaleString()} Units</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-mono font-bold text-emerald-400">
                          {symbol === activeSymbol ? `RM ${((qty as number) * parseFloat(price)).toLocaleString()}` : '--'}
                        </div>
                        <div className="text-[8px] text-[#8b949e] uppercase">EST Value</div>
                      </div>
                    </div>
                  ))}
                  {Object.values(portfolio).every(q => q === 0) && (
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
                  {stocks.filter(s => s.symbol.toLowerCase().includes(marketSearch.toLowerCase()) || s.name?.toLowerCase().includes(marketSearch.toLowerCase()) || s.code.includes(marketSearch)).map((stock) => (
                    <div 
                      key={stock.code} 
                      onClick={() => setActiveSymbol(`${stock.symbol}.MY`)}
                      className={`p-3 border rounded transition-colors cursor-pointer group flex justify-between items-center ${activeSymbol.includes(stock.symbol) ? 'bg-[#161b22] border-[#2ea043]' : 'bg-[#161b22] border-[#30363d] hover:border-[#8b949e]'}`}
                    >
                      <div className="flex flex-col">
                        <span className="text-[11px] font-mono font-bold text-[#f0f6fc] group-hover:text-[#2ea043]">{stock.symbol}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] text-[#8b949e]">{stock.code}</span>
                          {(portfolio[`${stock.symbol}.MY`] || 0) > 0 && (
                            <Badge className="h-3 text-[7px] bg-emerald-500/20 text-emerald-400 border-none px-1">
                              {portfolio[`${stock.symbol}.MY`]} U ({(portfolio[`${stock.symbol}.MY`] as number) / 100} LOTS)
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <ArrowUpRight className="w-3 h-3 text-[#2ea043] opacity-0 group-hover:opacity-100 transition-opacity" />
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
              <h1 className="text-lg font-bold text-[#f0f6fc] tracking-tight">{activeSymbol}</h1>
              <span className="text-xl font-mono font-bold text-[#2ea043]">{parseFloat(price).toFixed(3)}</span>
              <Badge variant="outline" className="text-[10px] font-mono text-[#2ea043] bg-[#2ea04311] border-[#2ea04333] px-2 py-0.5">
                +{((symbolHash % 10) / 100).toFixed(2)} ({((symbolHash % 15) / 10).toFixed(2)}%)
              </Badge>
            </div>
            <div className="flex gap-1.5">
              {['1m', '5m', '15m', '1h', 'D', 'W', 'M'].map((tf) => (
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
                 {showRSI ? '62.45' : 'OFF'}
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
                  <div className="text-[#8b949e] flex gap-2"><span className="text-[#8b949e]/50">[{new Date().toLocaleTimeString()}]</span> ANALYZING WHALE DATA: EPF VOLUME SPIKE DETECTED</div>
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
                <div className="p-5 space-y-6">
                  <div>
                    <label className="text-[10px] text-[#8b949e] uppercase font-bold tracking-wider">Transaction</label>
                    <div className="flex mt-2 bg-[#30363d] border border-[#30363d] rounded overflow-hidden p-0.5">
                      <button 
                        onClick={() => setTradeType("BUY")}
                        className={`flex-1 py-1.5 text-[10px] font-bold rounded-sm transition-all ${tradeType === "BUY" ? "bg-[#2ea043] text-white shadow-inner shadow-black/20" : "bg-transparent text-[#8b949e] hover:text-white"}`}
                      >
                        BUY
                      </button>
                      <button 
                        onClick={() => setTradeType("SELL")}
                        className={`flex-1 py-1.5 text-[10px] font-bold rounded-sm transition-all ${tradeType === "SELL" ? "bg-[#f85149] text-white shadow-inner shadow-black/20" : "bg-transparent text-[#8b949e] hover:text-white"}`}
                      >
                        SELL
                      </button>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label className="text-[10px] text-[#8b949e] uppercase font-bold">Quantity (Lots)</label>
                      <div className="relative mt-1.5 focus-within:ring-1 focus-within:ring-[#2ea043] rounded">
                        <Input 
                          type="number" 
                          value={quantity}
                          min={1}
                          onChange={(e) => setQuantity(e.target.value)}
                          className="w-full bg-[#0d1117] border-[#30363d] rounded text-xs font-mono text-[#f0f6fc] focus-visible:ring-0 h-9"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] text-[#8b949e] font-bold">
                          = {(parseInt(quantity) || 0) * 100} U
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] text-[#8b949e] uppercase font-bold">Order Type</label>
                      <div className="relative mt-1.5">
                        <select 
                          value={orderType}
                          onChange={(e) => setOrderType(e.target.value as any)}
                          className="w-full bg-[#0d1117] border border-[#30363d] rounded px-3 py-2 text-xs text-[#f0f6fc] outline-none focus:border-[#2ea043] transition-colors appearance-none"
                        >
                          <option value="MARKET">Market Order</option>
                          <option value="LIMIT">Limit Order</option>
                        </select>
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                          <ChevronRight className="w-3 h-3 text-[#8b949e] rotate-90" />
                        </div>
                      </div>
                    </div>

                    {orderType === 'LIMIT' && (
                      <motion.div 
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="space-y-1"
                      >
                        <label className="text-[10px] text-[#8b949e] uppercase font-bold">Limit Price (RM)</label>
                        <Input 
                          type="number" 
                          step="0.001"
                          value={price}
                          onChange={(e) => setPrice(e.target.value)}
                          className="w-full bg-[#0d1117] border-[#30363d] rounded text-xs font-mono text-[#f0f6fc] focus-visible:ring-[#2ea043] h-9"
                        />
                      </motion.div>
                    )}

                    <div className="pt-2 flex flex-col gap-2.5">
                      <Button 
                        onClick={triggerOrder}
                        className={`w-full py-5 text-white rounded font-bold transition-all shadow-lg text-xs ${tradeType === 'BUY' ? 'bg-[#2ea043] hover:bg-[#3fb950] shadow-emerald-500/10' : 'bg-[#f85149] hover:bg-[#da3633] shadow-rose-500/10'}`}
                      >
                        PLACE {tradeType} ORDER
                      </Button>
                      <Button variant="outline" className="w-full py-4 border-[#30363d] bg-[#21262d] hover:bg-[#30363d] text-blue-400 rounded text-[9px] font-black uppercase tracking-widest transition-all">
                        Execute Hedge Logic
                      </Button>
                    </div>
                  </div>
                </div>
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
              <ScrollArea className="flex-1 p-4" ref={chatScrollRef}>
                <div className="space-y-4">
                  {chatHistory.map((msg, i) => (
                    <div key={i} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                      <div className={`max-w-[85%] rounded p-3 text-xs font-mono whitespace-pre-wrap ${msg.role === 'user' ? 'bg-[#2ea043] text-white' : 'bg-[#161b22] border border-[#30363d] text-[#c9d1d9]'}`}>
                        {msg.text}
                      </div>
                    </div>
                  ))}
                  {isAgentTyping && (
                    <div className="flex flex-col items-start">
                      <div className="bg-[#161b22] border border-[#30363d] rounded p-3 text-xs flex gap-1">
                        <span className="w-1.5 h-1.5 bg-[#8b949e] rounded-full animate-bounce"></span>
                        <span className="w-1.5 h-1.5 bg-[#8b949e] rounded-full animate-bounce delay-75"></span>
                        <span className="w-1.5 h-1.5 bg-[#8b949e] rounded-full animate-bounce delay-150"></span>
                      </div>
                    </div>
                  )}
                </div>
              </ScrollArea>
              <div className="p-3 border-t border-[#30363d] bg-[#161b22] shrink-0">
                <form 
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAgentSubmit();
                  }}
                >
                  <Input 
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Enter command... (e.g. buy 5 lots of MAYBANK.MY)"
                    className="flex-1 bg-[#0d1117] border-[#30363d] rounded text-xs font-mono text-[#f0f6fc] focus-visible:ring-[#2ea043] h-9"
                    disabled={isAgentTyping}
                  />
                  <Button type="submit" disabled={isAgentTyping} className="bg-[#ab7df8] hover:bg-[#c29bfb] text-black font-bold h-9">
                    Send
                  </Button>
                </form>
              </div>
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
      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <DialogContent className="bg-[#161b22] border-[#30363d] text-[#c9d1d9] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-400">
              <AlertTriangle className="w-5 h-5" /> Confirm Significant Trade
            </DialogTitle>
            <DialogDescription className="text-[#8b949e]">
              You are about to place a {tradeType.toLowerCase()} order for <span className="text-white font-bold">{feesDetails.value.toLocaleString()} RM</span>. 
              Please verify the details below.
            </DialogDescription>
          </DialogHeader>
          <div className="bg-[#0d1117] rounded-md p-4 space-y-2 font-mono text-sm border border-[#30363d]">
            <div className="flex justify-between">
              <span className="text-[#8b949e]">Asset:</span>
              <span>{activeSymbol}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8b949e]">Quantity:</span>
              <span>{(parseInt(quantity) || 0) * 100} Units</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8b949e]">Est. Price:</span>
              <span>RM {parseFloat(price).toFixed(3)}</span>
            </div>
            <Separator className="bg-[#30363d]" />
            <div className="flex justify-between font-bold text-emerald-400">
              <span>Total Estimated Flow:</span>
              <span>RM {(feesDetails.value + feesDetails.total).toLocaleString()}</span>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsConfirmOpen(false)} className="border-[#30363d] hover:bg-[#30363d]">
              Cancel
            </Button>
            <Button onClick={handlePlaceOrder} className={tradeType === 'BUY' ? 'bg-[#2ea043] hover:bg-[#3fb950]' : 'bg-[#f85149] hover:bg-[#da3633]'}>
              Confirm {tradeType}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      {/* AI Agent Settings Dialog */}
      <Dialog open={isAgentSettingsOpen} onOpenChange={setIsAgentSettingsOpen}>
        <DialogContent className="bg-[#161b22] border-[#30363d] text-[#c9d1d9] sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#ab7df8]">
              <Settings className="w-5 h-5" /> AI Trader Configuration
            </DialogTitle>
            <DialogDescription className="text-[#8b949e]">
              Customize the behavior and privileges of the Agentic AI.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[#8b949e] mb-2 block">LLM Provider</label>
              <select 
                value={agentConfig.provider}
                onChange={(e) => setAgentConfig({...agentConfig, provider: e.target.value})}
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-3 py-2 text-xs text-[#f0f6fc] outline-none focus:border-[#ab7df8] transition-colors"
              >
                <option value="gemini">Google Gemini (Active)</option>
                <option value="claude">Anthropic Claude (Mock)</option>
                <option value="codex">OpenAI Codex (Mock)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[#8b949e] mb-2 block">Agent Persona (System Instruction)</label>
              <textarea 
                value={agentConfig.persona}
                onChange={(e) => setAgentConfig({...agentConfig, persona: e.target.value})}
                className="w-full h-32 bg-[#0d1117] border-[#30363d] border rounded p-3 text-xs font-mono text-[#f0f6fc] focus:outline-none focus:border-[#ab7df8] transition-colors resize-none"
                placeholder="Describe how the AI should behave..."
              />
            </div>
            <div className="bg-[#0d1117] p-4 border border-[#30363d] rounded flex flex-col gap-3">
              <label className="text-xs font-bold uppercase tracking-wider text-[#8b949e] mb-1 block">Execution Privileges</label>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-sm cursor-pointer hover:text-white">
                  <input type="checkbox" checked={agentConfig.allowBuy} onChange={(e) => setAgentConfig({...agentConfig, allowBuy: e.target.checked})} className="accent-[#ab7df8]" />
                  Allow BUY Execution
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer hover:text-white">
                  <input type="checkbox" checked={agentConfig.allowSell} onChange={(e) => setAgentConfig({...agentConfig, allowSell: e.target.checked})} className="accent-[#ab7df8]" />
                  Allow SELL Execution
                </label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => setIsAgentSettingsOpen(false)} className="bg-[#ab7df8] hover:bg-[#c29bfb] text-black">
              Save Configuration
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
