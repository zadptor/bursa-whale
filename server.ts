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

// --- MooMoo API Client Implementation ---
const HEADER_SIZE = 44;
class MooMooApiClient {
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
    if (this.connected) return Promise.resolve(true);

    if (this.client) {
      this.client.removeAllListeners();
      this.client.destroy();
      this.client = null;
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const settle = (result: boolean) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      this.client = net.createConnection({ port: this.port, host: this.host }, () => {
        console.log(`[MooMooApiClient] Connected to MooMoo API at ${this.host}:${this.port}`);
        this.client?.setTimeout(0);
        this.connected = true;
        this.initConnect();
        settle(true);
      });

      this.client.setTimeout(3000);
      this.client.on("data", (data) => this.handleData(data));
      this.client.on("timeout", () => {
        console.error(`[MooMooApiClient] Connection timed out at ${this.host}:${this.port}`);
        this.connected = false;
        this.client?.destroy();
        settle(false);
      });
      this.client.on("error", (err) => {
        console.error("[MooMooApiClient] Error:", err.message);
        this.connected = false;
        settle(false);
      });
      this.client.on("close", () => {
        this.connected = false;
        console.log("[MooMooApiClient] Connection closed");
      });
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
        console.error("[MooMooApiClient] Parse Error:", e);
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

  const MOOMOO_API_HOST = process.env.MOOMOO_API_HOST || "127.0.0.1";
  const MOOMOO_API_PORT = Number(process.env.MOOMOO_API_PORT || 11111);
  const moomooApi = new MooMooApiClient(MOOMOO_API_PORT, MOOMOO_API_HOST);
  moomooApi.connect();
  const accountSyncScript = path.join(__dirname, "scripts", "moomoo_account_sync.py");
  const marketSyncScript = path.join(__dirname, "scripts", "moomoo_market_sync.py");

  // --- Real-Time SSE Broadcaster ---
  let clients: any[] = [];
  const broadcast = (data: any) => {
    clients.forEach(client => client.res.write(`data: ${JSON.stringify(data)}\n\n`));
  };

  // Handle Real-Time Updates from MooMoo API (Proto 3005: Basic Quote, 3003: K-Line)
  moomooApi.onPush(3005, (data) => {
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
  let moomooApiAccID: string | null = null;
  let moomooApiSyncStatus = {
    connected: false,
    accountFound: false,
    lastSyncAt: null as string | null,
    lastError: null as string | null,
    account: null as any,
  };
  let isSyncingMooMooApiAccount = false;
  let whaleAlerts: any[] = [];
  let orders: any[] = [];
  let balance = 0;
  let portfolio: Record<string, number> = {};
  let positions: any[] = [];
  let stockCache: any[] = [];
  const bursaSearchCache = new Map<string, { expiresAt: number; stocks: any[] }>();

  const resetLiveData = (lastError: string | null) => {
    moomooApiAccID = null;
    balance = 0;
    portfolio = {};
    positions = [];
    stockCache = [];
    orders = [];
    whaleAlerts = [];
    moomooApiSyncStatus = {
      connected: moomooApi.connected,
      accountFound: false,
      lastSyncAt: null,
      lastError,
      account: null,
    };
    broadcast({
      type: "DISCONNECTED",
      message: lastError || "MooMoo API is disconnected",
      timestamp: new Date().toISOString(),
    });
  };

  const toMooMooApiCode = (symbol: string) => {
    const value = String(symbol || "").trim().toUpperCase();
    if (!value) return "";
    if (value.startsWith("MY.MY.")) return value.replace(/^(MY\.)+/, "MY.");
    if (value.startsWith("MY.")) return value;
    if (value.endsWith(".MY")) return `MY.${value.slice(0, -3)}`;
    if (!value.includes(".")) return `MY.${value}`;
    return value;
  };

  const normalizeStockSearchText = (value: string) => {
    return value
      .toUpperCase()
      .replace(/\bBERHAD\b/g, "")
      .replace(/\bBHD\b/g, "")
      .replace(/[^A-Z0-9]+/g, " ")
      .trim()
      .replace(/\s+/g, " ");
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
      if (!moomooApi.connected) {
        resolve(stockCache);
        return;
      }

      moomooApi.getStaticInfo(QOT_MARKET_MY, (data) => {
        if (data.s2c && data.s2c.staticInfoList) {
          const stocks = data.s2c.staticInfoList
            .map((s: any) => {
              const moomooApiCode = toMooMooApiCode(String(s.basic?.security?.code || ""));
              const code = moomooApiCode.split(".")[1] || "";
              const name = String(s.basic?.name || code);
              return {
                symbol: code,
                code,
                moomooApiCode,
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
      const payload = await runPythonJson(marketSyncScript, ["snapshot", ...stocks.map((stock) => stock.moomooApiCode)]);
      const snapshots = new Map<string, any>((payload.data || []).map((item: any) => [item.moomooApiCode, item]));
      return stocks.map((stock) => ({
        ...stock,
        ...(snapshots.get(stock.moomooApiCode) || {}),
      }));
    } catch (error: any) {
      console.warn(`[MooMooApiMarketSync] Snapshot unavailable: ${error.message || String(error)}`);
      return stocks;
    }
  };

  const searchYahooBursaStocks = async (query: string) => {
    const cacheKey = query.trim().toUpperCase();
    const cached = bursaSearchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.stocks;

    const queryVariants = Array.from(new Set([
      query.trim(),
      normalizeStockSearchText(query),
    ].filter(Boolean)));
    const seen = new Set<string>();
    const stocks: any[] = [];

    for (const queryVariant of queryVariants) {
      const url = new URL("https://query1.finance.yahoo.com/v1/finance/search");
      url.searchParams.set("q", queryVariant);
      url.searchParams.set("quotesCount", "20");
      url.searchParams.set("newsCount", "0");
      url.searchParams.set("lang", "en-US");
      url.searchParams.set("region", "MY");

      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 BursaWhale/1.0",
          "Accept": "application/json",
        },
      });
      if (!response.ok) {
        throw new Error(`Bursa directory lookup failed (${response.status})`);
      }

      const payload = await response.json();
      (payload.quotes || [])
        .filter((quote: any) => quote.quoteType === "EQUITY" && quote.exchange === "KLS" && String(quote.symbol || "").endsWith(".KL"))
        .forEach((quote: any) => {
          const code = String(quote.symbol).replace(/\.KL$/, "");
          const moomooApiCode = toMooMooApiCode(code);
          if (seen.has(moomooApiCode)) return;
          seen.add(moomooApiCode);
          stocks.push({
            symbol: code,
            code,
            moomooApiCode,
            name: String(quote.shortname || quote.longname || code).toUpperCase(),
            aliases: [quote.longname, quote.shortname].filter(Boolean),
            lotSize: 100,
          });
        });

      if (stocks.length > 0) break;
    }

    bursaSearchCache.set(cacheKey, {
      expiresAt: Date.now() + 10 * 60 * 1000,
      stocks,
    });
    return stocks;
  };

  const searchStocks = async (query: string, searchBy: "name" | "code") => {
    const normalizedQuery = query.trim().toUpperCase();
    if (!normalizedQuery) return [];

    const plainCode = normalizedQuery
      .replace(/^MY\./, "")
      .replace(/\.MY$/, "");
    const stocks = mergePositionStocks([...await searchYahooBursaStocks(query), ...await getStaticStocks()]);
    const matches = stocks
      .filter((stock) => {
        const code = String(stock.code || "").toUpperCase();
        const normalizedNameQuery = normalizeStockSearchText(normalizedQuery);
        const searchableNames = [
          String(stock.name || ""),
          ...((stock.aliases || []) as string[]),
        ].map(normalizeStockSearchText);
        const moomooApiCode = String(stock.moomooApiCode || "").toUpperCase();
        if (searchBy === "name") {
          return searchableNames.some((name) => name.startsWith(normalizedNameQuery) || normalizedNameQuery.startsWith(name));
        }
        return code.includes(plainCode) || moomooApiCode.includes(normalizedQuery);
      })
      .slice(0, 50);

    if (matches.length > 0) {
      return getStockSnapshots(matches);
    }

    if (searchBy === "name" || !/^[A-Z0-9]{1,12}$/.test(plainCode) || !/\d/.test(plainCode)) {
      return [];
    }

    const moomooApiCode = toMooMooApiCode(plainCode);
    try {
      const payload = await runPythonJson(marketSyncScript, ["snapshot", moomooApiCode]);
      const snapshot = (payload.data || []).filter((stock: any) => stock.moomooApiCode);
      if (snapshot.length > 0) return snapshot;
    } catch (error: any) {
      console.warn(`[MooMooApiMarketSync] Search snapshot unavailable: ${error.message || String(error)}`);
    }

    return [{
      symbol: plainCode,
      code: plainCode,
      moomooApiCode,
      name: moomooApiCode,
      lotSize: 100,
    }];
  };

  const mergePositionStocks = (stocks: any[]) => {
    const byCode = new Map(stocks.map((stock) => [stock.moomooApiCode, stock]));
    positions.forEach((position) => {
      const existing = byCode.get(position.symbol) || {};
      byCode.set(position.symbol, {
        symbol: position.code,
        code: position.code,
        moomooApiCode: position.symbol,
        name: position.name || existing.name || position.symbol,
        currentPrice: position.currentPrice || existing.currentPrice,
        lotSize: existing.lotSize || 100,
        ...existing,
      });
    });
    return Array.from(byCode.values());
  };

  const mergeStockCache = (stocks: any[]) => {
    const byCode = new Map(stockCache.map((stock) => [stock.moomooApiCode, stock]));
    stocks.forEach((stock) => {
      if (stock.moomooApiCode) {
        byCode.set(stock.moomooApiCode, {
          ...(byCode.get(stock.moomooApiCode) || {}),
          ...stock,
        });
      }
    });
    stockCache = Array.from(byCode.values());
  };

  const currentPriceFallbackHistory = (symbol: string, timeframe = "D") => {
    const position = positions.find((item) => item.symbol === symbol);
    const cachedStock = stockCache.find((item) => item.moomooApiCode === symbol);
    const currentPrice = position?.currentPrice || cachedStock?.currentPrice;
    if (!currentPrice) return null;
    const time = ["D", "W", "M", "Y"].includes(timeframe)
      ? new Date().toISOString().slice(0, 10)
      : Math.floor(Date.now() / 1000);
    const open = cachedStock?.open || currentPrice;
    const high = cachedStock?.high || currentPrice;
    const low = cachedStock?.low || currentPrice;
    return {
      code: symbol,
      timeframe,
      source: position ? "account-position" : "quote-snapshot",
      data: [{
        time,
        open,
        high,
        low,
        close: currentPrice,
        volume: cachedStock?.volume || 0,
      }],
    };
  };

  const toYahooBursaSymbol = (symbol: string) => {
    const plainCode = toMooMooApiCode(symbol).split(".")[1] || "";
    return `${plainCode}.KL`;
  };

  const getYahooHistoryOptions = (timeframe: string) => {
    const options: Record<string, { interval: string; range: string }> = {
      "1m": { interval: "1m", range: "7d" },
      "5m": { interval: "5m", range: "60d" },
      "15m": { interval: "15m", range: "60d" },
      "1h": { interval: "60m", range: "730d" },
      "D": { interval: "1d", range: "5y" },
      "W": { interval: "1wk", range: "10y" },
      "M": { interval: "1mo", range: "20y" },
      "Y": { interval: "3mo", range: "max" },
    };
    return options[timeframe] || options.D;
  };

  const getYahooHistory = async (symbol: string, timeframe: string) => {
    const yahooSymbol = toYahooBursaSymbol(symbol);
    const { interval, range } = getYahooHistoryOptions(timeframe);
    const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}`);
    url.searchParams.set("interval", interval);
    url.searchParams.set("range", range);
    url.searchParams.set("includePrePost", "false");
    url.searchParams.set("events", "history");

    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 BursaWhale/1.0",
        "Accept": "application/json",
      },
    });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload?.chart?.error?.description || "Yahoo chart request failed");
    }

    const result = payload?.chart?.result?.[0];
    const error = payload?.chart?.error;
    if (error) {
      throw new Error(error.description || "Yahoo chart request failed");
    }

    const timestamps: number[] = result?.timestamp || [];
    const quote = result?.indicators?.quote?.[0] || {};
    const candles = timestamps
      .map((timestamp, index) => {
        const open = Number(quote.open?.[index]);
        const high = Number(quote.high?.[index]);
        const low = Number(quote.low?.[index]);
        const close = Number(quote.close?.[index]);
        if (![open, high, low, close].every(Number.isFinite)) return null;
        return {
          time: ["D", "W", "M", "Y"].includes(timeframe)
            ? new Date(timestamp * 1000).toISOString().slice(0, 10)
            : timestamp,
          open,
          high,
          low,
          close,
          volume: Number(quote.volume?.[index]) || 0,
        };
      })
      .filter(Boolean);

    if (candles.length === 0) {
      throw new Error(`Yahoo chart data unavailable for ${yahooSymbol}`);
    }

    return {
      code: symbol,
      yahooSymbol,
      timeframe,
      source: "yahoo",
      data: candles,
    };
  };

  const syncMooMooApiAccount = async () => {
    if (isSyncingMooMooApiAccount) return;
    if (!moomooApi.connected) {
      resetLiveData(`MooMoo API is not reachable at ${MOOMOO_API_HOST}:${MOOMOO_API_PORT}`);
      return;
    }
    isSyncingMooMooApiAccount = true;
    moomooApiSyncStatus.connected = moomooApi.connected;
    try {
      const payload = await runAccountSyncScript();
      moomooApiAccID = payload.account.acc_id;
      balance = payload.funds.cash;
      portfolio = {};
      positions = [];

      payload.positions.forEach((position: any) => {
        const rawCode = String(position.code || "");
        const key = toMooMooApiCode(rawCode);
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

      moomooApiSyncStatus = {
        connected: moomooApi.connected,
        accountFound: true,
        lastSyncAt: new Date().toISOString(),
        lastError: null,
        account: payload.account,
      };
      console.log(`[MooMooApiSync] Synced account ${moomooApiAccID}`);
    } catch (error: any) {
      moomooApiSyncStatus = {
        ...moomooApiSyncStatus,
        connected: moomooApi.connected,
        accountFound: false,
        lastError: error.message || String(error),
      };
      console.warn(`[MooMooApiSync] Account sync failed: ${moomooApiSyncStatus.lastError}`);
    } finally {
      isSyncingMooMooApiAccount = false;
    }
  };

  setTimeout(syncMooMooApiAccount, 1000);
  setInterval(syncMooMooApiAccount, 10000); // Sync every 10s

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
    if (moomooApi.connected) {
      const stocks = await getStaticStocks();
      const securities = stocks.map(s => ({ market: QOT_MARKET_MY, code: s.code }));
      moomooApi.subscribe(securities, [1, 2]); // 1: Basic, 2: K-line
    }
  }, 30000);

  // --- API Routes ---
  app.get("/api/account", (req, res) => {
    if (!moomooApi.connected) {
      resetLiveData(`MooMoo API is not reachable at ${MOOMOO_API_HOST}:${MOOMOO_API_PORT}`);
    }
    res.json({ balance, portfolio, positions, moomooApi: moomooApiSyncStatus });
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
    if (!moomooApi.connected) {
      resetLiveData(`MooMoo API is not reachable at ${MOOMOO_API_HOST}:${MOOMOO_API_PORT}`);
      return res.status(503).json({ error: moomooApiSyncStatus.lastError });
    }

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
      if (!moomooApi.connected) {
        resetLiveData(`MooMoo API is not reachable at ${MOOMOO_API_HOST}:${MOOMOO_API_PORT}`);
        return res.status(503).json({ error: moomooApiSyncStatus.lastError });
      }
      const stocks = await getStaticStocks();
      const stocksWithPrices = await getStockSnapshots(stocks);
      const mergedStocks = mergePositionStocks(stocksWithPrices);
      stockCache = mergedStocks;
      res.json(mergedStocks);
    } catch (error: any) {
      res.status(503).json({ error: error.message || "Unable to retrieve Bursa stocks from MooMoo API" });
    }
  });

  app.get("/api/stocks/search", async (req, res) => {
    try {
      if (!moomooApi.connected) {
        resetLiveData(`MooMoo API is not reachable at ${MOOMOO_API_HOST}:${MOOMOO_API_PORT}`);
        return res.status(503).json({ error: moomooApiSyncStatus.lastError });
      }

      const query = String(req.query.q || "");
      const searchBy = req.query.by === "code" ? "code" : "name";
      if (!query.trim()) {
        return res.status(400).json({ error: "Missing search query" });
      }

      const results = await searchStocks(query, searchBy);
      if (results.length === 0) {
        return res.status(404).json({ error: `No active Bursa stock found for "${query}"` });
      }

      mergeStockCache(results);
      res.json(results);
    } catch (error: any) {
      res.status(503).json({ error: error.message || "Unable to search Bursa stocks from MooMoo API" });
    }
  });

  app.get("/api/history", async (req, res) => {
    try {
      if (!moomooApi.connected) {
        resetLiveData(`MooMoo API is not reachable at ${MOOMOO_API_HOST}:${MOOMOO_API_PORT}`);
        return res.status(503).json({ error: moomooApiSyncStatus.lastError });
      }
      const symbol = toMooMooApiCode(String(req.query.symbol || ""));
      const timeframe = String(req.query.timeframe || "D");
      const source = req.query.source === "moomoo" ? "moomoo" : "yahoo";
      if (!symbol) {
        return res.status(400).json({ error: "Missing symbol" });
      }

      if (source === "yahoo") {
        const payload = await getYahooHistory(symbol, timeframe);
        res.json(payload);
        return;
      }

      try {
        const payload = await runPythonJson(marketSyncScript, ["history", symbol, "--timeframe", timeframe]);
        if (!Array.isArray(payload.data) || payload.data.length === 0) {
          const fallback = currentPriceFallbackHistory(symbol, timeframe);
          if (fallback) {
            res.json(fallback);
            return;
          }
        }
        res.json(payload);
      } catch (error: any) {
        try {
          const snapshotPayload = await runPythonJson(marketSyncScript, ["snapshot", symbol]);
          mergeStockCache(snapshotPayload.data || []);
        } catch (snapshotError: any) {
          console.warn(`[MooMooApiMarketSync] History fallback snapshot unavailable: ${snapshotError.message || String(snapshotError)}`);
        }
        const fallback = currentPriceFallbackHistory(symbol, timeframe);
        if (fallback) {
          res.json(fallback);
          return;
        }
        throw error;
      }
    } catch (error: any) {
      res.status(503).json({ error: error.message || "Unable to retrieve history from MooMoo API" });
    }
  });

  app.get("/api/market-status", (req, res) => {
    if (!moomooApi.connected && moomooApiSyncStatus.connected) {
      resetLiveData(`MooMoo API is not reachable at ${MOOMOO_API_HOST}:${MOOMOO_API_PORT}`);
    }
    res.json({ 
      status: moomooApi.connected ? "connected" : "disconnected",
      connected: moomooApi.connected,
      accountFound: moomooApiSyncStatus.accountFound,
      lastSyncAt: moomooApiSyncStatus.lastSyncAt,
      lastError: moomooApiSyncStatus.lastError,
      source: "MooMoo API",
      market: "Bursa Malaysia (MY)",
      host: MOOMOO_API_HOST,
      port: MOOMOO_API_PORT,
    });
  });

  app.post("/api/connect", async (req, res) => {
    const connected = await moomooApi.connect();
    if (!connected) {
      resetLiveData(`MooMoo API is not reachable at ${MOOMOO_API_HOST}:${MOOMOO_API_PORT}`);
      return res.status(503).json({
        connected: false,
        accountFound: false,
        lastError: moomooApiSyncStatus.lastError,
        host: MOOMOO_API_HOST,
        port: MOOMOO_API_PORT,
      });
    }

    await syncMooMooApiAccount();
    res.json({
      connected: moomooApi.connected,
      accountFound: moomooApiSyncStatus.accountFound,
      lastSyncAt: moomooApiSyncStatus.lastSyncAt,
      lastError: moomooApiSyncStatus.lastError,
      host: MOOMOO_API_HOST,
      port: MOOMOO_API_PORT,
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
