import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import net from "net";
import crypto from "crypto";
import { execFile } from "child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QOT_MARKET_MY = 61;

// --- Futu OpenD Client Implementation ---
const HEADER_SIZE = 44;
class FutuClient {
  private client: net.Socket | null = null;
  private serialNo = 0;
  private callbacks = new Map<number, (data: any) => void>();
  private pushHandlers = new Map<number, (data: any) => void>();
  private receiveBuffer = Buffer.alloc(0);
  public connected = false;

  constructor(private port: number, private host: string) {}

  onPush(protoID: number, handler: (data: any) => void) {
    this.pushHandlers.set(protoID, handler);
  }

  connect() {
    this.client = net.createConnection({ port: this.port, host: this.host }, () => {
      console.log(`[FutuClient] Connected to OpenD at ${this.host}:${this.port}`);
      this.connected = true;
      this.initConnect();
    });

    this.client.on("data", (data) => this.handleData(data));
    this.client.on("error", (err) => {
      console.error("[FutuClient] Error:", err.message);
      this.connected = false;
    });
    this.client.on("close", () => {
      this.connected = false;
      console.log("[FutuClient] Connection closed");
    });
  }

  private initConnect() {
    this.send(1001, {
      c2s: { clientVer: 101, clientID: "AI-Studio-App", recvNotify: true }
    });
  }

  public subscribe(symbols: { market: number, code: string }[], subTypes: number[]) {
    this.send(3001, {
      c2s: {
        securityList: symbols,
        subTypeList: subTypes,
        isSubOrUnSub: true,
        isRegOrUnRegPush: true
      }
    });
  }

  public getStaticInfo(market: number, callback: (data: any) => void) {
    this.send(3202, {
      c2s: { market: market, secType: 3 }
    }, callback);
  }

  public getAccList(callback: (data: any) => void) {
    this.send(2007, { c2s: { userID: 0 } }, callback);
  }

  public getAccInfo(accID: number | string, callback: (data: any) => void) {
    this.send(2001, { c2s: { accID: accID } }, callback);
  }

  public getPositions(accID: number | string, callback: (data: any) => void) {
    this.send(2002, { c2s: { accID: accID } }, callback);
  }

  private send(protoID: number, body: any, callback?: (data: any) => void) {
    if (!this.client || !this.connected) return;
    const serial = ++this.serialNo;
    if (callback) this.callbacks.set(serial, callback);

    const bodyStr = JSON.stringify(body);
    const bodyBuf = Buffer.from(bodyStr);
    const headerBuf = Buffer.alloc(HEADER_SIZE);

    headerBuf.write("FT", 0);
    headerBuf.writeUInt32LE(protoID, 2);
    headerBuf.writeUInt8(1, 6); // JSON format
    headerBuf.writeUInt8(0, 7); // ProtoVer
    headerBuf.writeUInt32LE(serial, 8);
    headerBuf.writeUInt32LE(bodyBuf.length, 12);
    
    const sha1 = crypto.createHash("sha1").update(bodyBuf).digest();
    sha1.copy(headerBuf, 16);

    this.client.write(Buffer.concat([headerBuf, bodyBuf]));
  }

  private handleData(data: Buffer) {
    this.receiveBuffer = Buffer.concat([this.receiveBuffer, data]);
    let offset = 0;
    while (offset < this.receiveBuffer.length) {
      if (this.receiveBuffer.length - offset < HEADER_SIZE) break;
      const protoID = this.receiveBuffer.readUInt32LE(offset + 2);
      const serial = this.receiveBuffer.readUInt32LE(offset + 8);
      const bodyLen = this.receiveBuffer.readUInt32LE(offset + 12);
      
      if (this.receiveBuffer.length - offset < HEADER_SIZE + bodyLen) break;
      const bodyStr = this.receiveBuffer.slice(offset + HEADER_SIZE, offset + HEADER_SIZE + bodyLen).toString();
      
      try {
        const response = JSON.parse(bodyStr);
        
        // Handle Request-Response
        const callback = this.callbacks.get(serial);
        if (callback) {
          callback(response);
          this.callbacks.delete(serial);
        }

        // Handle Push Data
        const pushHandler = this.pushHandlers.get(protoID);
        if (pushHandler) {
          pushHandler(response);
        }
      } catch (e) {
        console.error("[FutuClient] Parse Error:", e);
      }
      offset += HEADER_SIZE + bodyLen;
    }
    this.receiveBuffer = this.receiveBuffer.slice(offset);
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const HOST = process.env.HOST || "localhost";
  app.use(express.json());

  const futu = new FutuClient(11111, "127.0.0.1");
  futu.connect();
  const accountSyncScript = path.join(__dirname, "scripts", "futu_account_sync.py");
  const marketSyncScript = path.join(__dirname, "scripts", "futu_market_sync.py");

  // --- Real-Time SSE Broadcaster ---
  let clients: any[] = [];
  const broadcast = (data: any) => {
    clients.forEach(client => client.res.write(`data: ${JSON.stringify(data)}\n\n`));
  };

  // Handle Real-Time Updates from Futu (Proto 3005: Basic Quote, 3003: K-Line)
  futu.onPush(3005, (data) => {
    if (data.s2c && data.s2c.basicQotList) {
      data.s2c.basicQotList.forEach((q: any) => {
        broadcast({
          type: "QUOTE",
          symbol: `MY.${q.security.code}`,
          price: q.curPrice,
          high: q.highPrice,
          low: q.lowPrice,
          volume: q.volume,
          timestamp: new Date().toISOString()
        });
      });
    }
  });

  // --- Backend Logic Migration ---
  let futuAccID: string | null = null;
  let futuSyncStatus = {
    connected: false,
    accountFound: false,
    lastSyncAt: null as string | null,
    lastError: null as string | null,
    account: null as any,
  };
  let isSyncingFutuAccount = false;
  let whaleAlerts: any[] = [];
  let orders: any[] = [];
  let balance = 0;
  let portfolio: Record<string, number> = {};
  let positions: any[] = [];
  let stockCache: any[] = [];

  const toFutuCode = (symbol: string) => {
    if (!symbol) return "";
    if (symbol.startsWith("MY.")) return symbol;
    if (symbol.endsWith(".MY")) return `MY.${symbol.slice(0, -3)}`;
    if (!symbol.includes(".")) return `MY.${symbol}`;
    return symbol;
  };

  const runPythonJson = (script: string, args: string[] = []) => {
    return new Promise<any>((resolve, reject) => {
      execFile("python", [script, ...args], { timeout: 45000 }, (error, stdout, stderr) => {
        const jsonLine = stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.startsWith("{") && line.endsWith("}"))
          .pop();

        if (!jsonLine) {
          reject(new Error(stderr.trim() || "Account sync returned no JSON"));
          return;
        }

        try {
          const payload = JSON.parse(jsonLine);
          if (payload.error) {
            reject(new Error(payload.error));
            return;
          }
          resolve(payload);
        } catch (parseError) {
          reject(parseError);
        }
      });
    });
  };

  const runAccountSyncScript = () => runPythonJson(accountSyncScript);

  const getStaticStocks = () => {
    return new Promise<any[]>((resolve) => {
      if (!futu.connected) {
        resolve(stockCache);
        return;
      }

      futu.getStaticInfo(QOT_MARKET_MY, (data) => {
        if (data.s2c && data.s2c.staticInfoList) {
          const stocks = data.s2c.staticInfoList
            .map((s: any) => {
              const code = String(s.basic?.security?.code || "");
              const name = String(s.basic?.name || code);
              return {
                symbol: code,
                code,
                futuCode: `MY.${code}`,
                name,
              };
            })
            .filter((s: any) => s.code);
          stockCache = stocks;
          resolve(stocks);
          return;
        }
        resolve(stockCache);
      });
    });
  };

  const getStockSnapshots = async (stocks: any[]) => {
    if (stocks.length === 0) return [];
    try {
      const payload = await runPythonJson(marketSyncScript, ["snapshot", ...stocks.map((stock) => stock.futuCode)]);
      const snapshots = new Map<string, any>((payload.data || []).map((item: any) => [item.futuCode, item]));
      return stocks.map((stock) => ({
        ...stock,
        ...(snapshots.get(stock.futuCode) || {}),
      }));
    } catch (error: any) {
      console.warn(`[MarketSync] Snapshot unavailable: ${error.message || String(error)}`);
      return stocks;
    }
  };

  const mergePositionStocks = (stocks: any[]) => {
    const byCode = new Map(stocks.map((stock) => [stock.futuCode, stock]));
    positions.forEach((position) => {
      const existing = byCode.get(position.symbol) || {};
      byCode.set(position.symbol, {
        symbol: position.code,
        code: position.code,
        futuCode: position.symbol,
        name: position.name || existing.name || position.symbol,
        currentPrice: position.currentPrice || existing.currentPrice,
        lotSize: existing.lotSize || 100,
        ...existing,
      });
    });
    return Array.from(byCode.values());
  };

  const currentPriceFallbackHistory = (symbol: string) => {
    const position = positions.find((item) => item.symbol === symbol);
    if (!position?.currentPrice) return null;
    const today = new Date().toISOString().slice(0, 10);
    return {
      code: symbol,
      timeframe: "D",
      source: "account-position",
      data: [{
        time: today,
        open: position.currentPrice,
        high: position.currentPrice,
        low: position.currentPrice,
        close: position.currentPrice,
        volume: 0,
      }],
    };
  };

  const syncFutuAccount = async () => {
    if (isSyncingFutuAccount) return;
    isSyncingFutuAccount = true;
    futuSyncStatus.connected = futu.connected;
    try {
      const payload = await runAccountSyncScript();
      futuAccID = payload.account.acc_id;
      balance = payload.funds.cash;
      portfolio = {};
      positions = [];

      payload.positions.forEach((position: any) => {
        const rawCode = String(position.code || "");
        const key = toFutuCode(rawCode);
        portfolio[key] = position.qty;
        positions.push({
          symbol: key,
          code: key.split(".")[1] || key,
          name: position.name || key,
          quantity: position.qty,
          currentPrice: position.current_price,
          marketValue: position.market_value || position.qty * position.current_price,
        });
      });

      futuSyncStatus = {
        connected: futu.connected,
        accountFound: true,
        lastSyncAt: new Date().toISOString(),
        lastError: null,
        account: payload.account,
      };
      console.log(`[FutuSync] Synced account ${futuAccID}`);
    } catch (error: any) {
      futuSyncStatus = {
        ...futuSyncStatus,
        connected: futu.connected,
        accountFound: false,
        lastError: error.message || String(error),
      };
      console.warn(`[FutuSync] Account sync failed: ${futuSyncStatus.lastError}`);
    } finally {
      isSyncingFutuAccount = false;
    }
  };

  setTimeout(syncFutuAccount, 1000);
  setInterval(syncFutuAccount, 10000); // Sync every 10s

  const calculateFees = (quantity: number, price: number) => {
    const totalValue = quantity * price;
    const commission = Math.max(3, totalValue * 0.0003); // RM 3 min or 0.03%
    const platformFee = Math.max(3, totalValue * 0.0003); 
    
    return {
      commission: parseFloat(commission.toFixed(2)),
      platformFee: parseFloat(platformFee.toFixed(2)),
      totalFees: parseFloat((commission + platformFee).toFixed(2))
    };
  };

  // Subscribe to real-time quotes if connected
  setInterval(async () => {
    if (futu.connected) {
      const stocks = await getStaticStocks();
      const securities = stocks.map(s => ({ market: QOT_MARKET_MY, code: s.code }));
      futu.subscribe(securities, [1, 2]); // 1: Basic, 2: K-line
    }
  }, 30000);

  // --- API Routes ---
  app.get("/api/account", (req, res) => {
    res.json({ balance, portfolio, positions, futu: futuSyncStatus });
  });

  app.get("/api/market-stream", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const clientId = Date.now();
    const newClient = { id: clientId, res };
    clients.push(newClient);

    req.on("close", () => {
      clients = clients.filter(c => c.id !== clientId);
    });
  });

  app.post("/api/order", (req, res) => {
    const { symbol, type, quantity, price } = req.body;
    if (!symbol || !type || !quantity || !price) {
      return res.status(400).json({ error: "Missing order details" });
    }

    const qty = Number(quantity);
    const prc = Number(price);
    const fees = calculateFees(qty, prc);
    const totalValue = qty * prc;

    if (type.toUpperCase() === 'BUY') {
      const requiredCash = totalValue + fees.totalFees;
      if (balance < requiredCash) {
        return res.status(400).json({ error: `Insufficient RM balance. Required: RM ${requiredCash.toFixed(2)}, Available: RM ${balance.toFixed(2)}` });
      }
      balance -= requiredCash;
      portfolio[symbol] = (portfolio[symbol] || 0) + qty;
    } else if (type.toUpperCase() === 'SELL') {
      const availableHolding = portfolio[symbol] || 0;
      if (availableHolding < qty) {
        return res.status(400).json({ error: `Insufficient holdings. Required: ${qty} units, Available: ${availableHolding} units` });
      }
      balance += (totalValue - fees.totalFees);
      portfolio[symbol] -= qty;
    }

    const order = {
      id: `ORD-${Date.now()}`,
      symbol,
      type: type.toUpperCase(),
      quantity: qty,
      price: prc,
      fees,
      total: parseFloat((totalValue + (type.toUpperCase() === 'BUY' ? fees.totalFees : -fees.totalFees)).toFixed(2)),
      status: "EXECUTED",
      timestamp: new Date().toISOString()
    };

    orders.unshift(order);
    console.log(`[OrderEngine] Executed ${type} for ${symbol}: ${quantity} @ ${price}`);
    res.json({ success: true, order, balance, portfolio });
  });

  app.get("/api/orders", (req, res) => {
    res.json(orders);
  });

  app.get("/api/whale-alerts", (req, res) => {
    res.json(whaleAlerts);
  });

  app.get("/api/stocks", async (req, res) => {
    try {
      const stocks = await getStaticStocks();
      const stocksWithPrices = await getStockSnapshots(stocks);
      const mergedStocks = mergePositionStocks(stocksWithPrices);
      stockCache = mergedStocks;
      res.json(mergedStocks);
    } catch (error: any) {
      res.status(503).json({ error: error.message || "Unable to retrieve Bursa stocks from OpenD" });
    }
  });

  app.get("/api/history", async (req, res) => {
    try {
      const symbol = toFutuCode(String(req.query.symbol || ""));
      const timeframe = String(req.query.timeframe || "D");
      if (!symbol) {
        return res.status(400).json({ error: "Missing symbol" });
      }
      try {
        const payload = await runPythonJson(marketSyncScript, ["history", symbol, "--timeframe", timeframe]);
        res.json(payload);
      } catch (error: any) {
        const fallback = currentPriceFallbackHistory(symbol);
        if (fallback) {
          res.json(fallback);
          return;
        }
        throw error;
      }
    } catch (error: any) {
      res.status(503).json({ error: error.message || "Unable to retrieve history from OpenD" });
    }
  });

  app.get("/api/market-status", (req, res) => {
    res.json({ 
      status: futu.connected ? "connected" : "disconnected", 
      source: "FutuOpenD",
      market: "Bursa Malaysia (MY)"
    });
  });

  // --- Vite / Frontend Setup ---
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
  });
}

startServer();
