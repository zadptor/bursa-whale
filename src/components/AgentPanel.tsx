import React from "react";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

interface AgentPanelProps {
  chatScrollRef: React.RefObject<HTMLDivElement>;
  chatHistory: { role: string; text: string }[];
  isAgentTyping: boolean;
  chatInput: string;
  setChatInput: (val: string) => void;
  handleAgentSubmit: () => void;
}

export function AgentPanel({
  chatScrollRef,
  chatHistory,
  isAgentTyping,
  chatInput,
  setChatInput,
  handleAgentSubmit
}: AgentPanelProps) {
  return (
    <div className="flex-1 overflow-hidden flex flex-col h-full bg-[#0d1117]">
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
    </div>
  );
}
