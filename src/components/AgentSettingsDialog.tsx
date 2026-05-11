import { Settings } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/Dialog";

export interface AgentConfig {
  persona: string;
  provider: string;
  allowBuy: boolean;
  allowSell: boolean;
}

interface AgentSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agentConfig: AgentConfig;
  setAgentConfig: (config: AgentConfig) => void;
}

export function AgentSettingsDialog({
  open,
  onOpenChange,
  agentConfig,
  setAgentConfig
}: AgentSettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
              onChange={(e) => setAgentConfig({ ...agentConfig, provider: e.target.value })}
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
              onChange={(e) => setAgentConfig({ ...agentConfig, persona: e.target.value })}
              className="w-full h-32 bg-[#0d1117] border-[#30363d] border rounded p-3 text-xs font-mono text-[#f0f6fc] focus:outline-none focus:border-[#ab7df8] transition-colors resize-none"
              placeholder="Describe how the AI should behave..."
            />
          </div>
          <div className="bg-[#0d1117] p-4 border border-[#30363d] rounded flex flex-col gap-3">
            <label className="text-xs font-bold uppercase tracking-wider text-[#8b949e] mb-1 block">Execution Privileges</label>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-sm cursor-pointer hover:text-white">
                <input 
                  type="checkbox" 
                  checked={agentConfig.allowBuy} 
                  onChange={(e) => setAgentConfig({ ...agentConfig, allowBuy: e.target.checked })} 
                  className="accent-[#ab7df8]" 
                />
                Allow BUY Execution
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer hover:text-white">
                <input 
                  type="checkbox" 
                  checked={agentConfig.allowSell} 
                  onChange={(e) => setAgentConfig({ ...agentConfig, allowSell: e.target.checked })} 
                  className="accent-[#ab7df8]" 
                />
                Allow SELL Execution
              </label>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} className="bg-[#ab7df8] hover:bg-[#c29bfb] text-black">
            Save Configuration
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
