import React, { useState, useRef, useEffect } from "react";
import { GoogleGenAI, Type } from "@google/genai";
import { AgentConfig } from "@/components/AgentSettingsDialog";

export function useAgent(
  agentConfig: AgentConfig,
  balance: number,
  portfolio: Record<string, number>,
  activeSymbol: string,
  price: string,
  setBalance: (balance: number) => void,
  setPortfolio: (portfolio: Record<string, number>) => void,
  setOrderLogs: React.Dispatch<React.SetStateAction<any[]>>
) {
  const [chatHistory, setChatHistory] = useState<{role: string, text: string}[]>([
    {role: "model", text: "Agent initialized. I exclusively manage and monitor MAYBANK stock."}
  ]);
  const [chatInput, setChatInput] = useState("");
  const [isAgentTyping, setIsAgentTyping] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatHistory, isAgentTyping]);

  const executeTrade = async (type: string, symbol: string, qty: number, executePrice: string) => {
    return fetch('/api/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol, type, quantity: qty * 100, price: parseFloat(executePrice) })
    }).then(res => res.json());
  };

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

        const getAccountFunc = { name: "getAccountStatus", description: "Gets the current available balance (RM) and portfolio holdings.", parameters: { type: Type.OBJECT, properties: {} } };
        const getPriceFunc = { 
          name: "getCurrentPrice", 
          description: "Gets the current price for a specific stock symbol.", 
          parameters: { 
            type: Type.OBJECT, 
            properties: {
              symbol: { type: Type.STRING, description: "The stock symbol, e.g. MAYBANK.MY" }
            },
            required: ["symbol"]
          } 
        };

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

          for (const call of response.functionCalls) {
            if (call.name === 'getAccountStatus') {
              aiText += `- Checked account. Balance: RM ${balance}. Portfolio Holdings: ${JSON.stringify(portfolio)}\n`;
            } else if (call.name === 'getCurrentPrice') {
              const args = call.args as any;
              aiText += `- Checked current price for ${args.symbol}: RM ${price}\n`;
            } else if (call.name === 'buyStock' && agentConfig.allowBuy) {
              const args = call.args as any;
              aiText += `- Executing BUY: ${args.quantityLots} lots of ${args.symbol}...\n`;
              try {
                const result = await executeTrade('BUY', args.symbol, args.quantityLots, price);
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
              try {
                const result = await executeTrade('SELL', args.symbol, args.quantityLots, price);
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

  return {
    chatHistory,
    chatInput,
    setChatInput,
    isAgentTyping,
    chatScrollRef,
    handleAgentSubmit
  };
}
