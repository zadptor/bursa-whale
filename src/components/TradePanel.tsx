import { ChevronRight } from "lucide-react";
import { motion } from "motion/react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

interface TradePanelProps {
  tradeType: "BUY" | "SELL";
  setTradeType: (val: "BUY" | "SELL") => void;
  quantity: string;
  setQuantity: (val: string) => void;
  orderType: "MARKET" | "LIMIT";
  setOrderType: (val: "MARKET" | "LIMIT") => void;
  price: string;
  setPrice: (val: string) => void;
  triggerOrder: () => void;
}

export function TradePanel({
  tradeType,
  setTradeType,
  quantity,
  setQuantity,
  orderType,
  setOrderType,
  price,
  setPrice,
  triggerOrder
}: TradePanelProps) {
  return (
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
              onChange={(e) => setOrderType(e.target.value as "MARKET" | "LIMIT")}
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
  );
}
