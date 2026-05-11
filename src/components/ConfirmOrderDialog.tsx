import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Separator } from "@/components/ui/Separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/Dialog";

interface ConfirmOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tradeType: "BUY" | "SELL";
  activeSymbol: string;
  quantity: string;
  price: string;
  feesDetails: {
    commission: number;
    platform: number;
    total: number;
    value: number;
  };
  handlePlaceOrder: () => void;
}

export function ConfirmOrderDialog({
  open,
  onOpenChange,
  tradeType,
  activeSymbol,
  quantity,
  price,
  feesDetails,
  handlePlaceOrder
}: ConfirmOrderDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
          <Button variant="outline" onClick={() => onOpenChange(false)} className="border-[#30363d] hover:bg-[#30363d]">
            Cancel
          </Button>
          <Button onClick={handlePlaceOrder} className={tradeType === 'BUY' ? 'bg-[#2ea043] hover:bg-[#3fb950]' : 'bg-[#f85149] hover:bg-[#da3633]'}>
            Confirm {tradeType}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
