/* eslint-disable @typescript-eslint/no-explicit-any */

export interface CurrencyPair {
  symbol: string;
  bid: number;
  ask: number;
  change: number;
  decimal: number;
  volume: string;
}

export function subscribeMarketData(onUpdate: (pairs: CurrencyPair[]) => void) {
  const ws = new WebSocket("ws://localhost:8180");
  // Persist lastPrices across updates
  const lastPrices: Record<string, number> = {};

  ws.onopen = () => {
    ws.send(JSON.stringify({ message: "SUBSCRIBE" }));
  };
  ws.onclose = () => {
    ws.close();
  };
  ws.onerror = (error) => {
    console.error("WebSocket error:", error);
  };
  ws.onmessage = (event) => {
    const raw = JSON.parse(event.data);
    const updates = Array.isArray(raw) ? raw : [raw];

    const pairs: CurrencyPair[] = updates
      .filter(
        (data: any) =>
          typeof data.symbol === "string" &&
          data.symbol.length > 0 &&
          data.buyPrice !== undefined &&
          data.sellPrice !== undefined &&
          data.price !== undefined
      )
      .map((data: any) => {
        // console.log("Received data:", data);

        const symbol = `${data.symbol}/USDT`;
        const decimals = data.decimal ?? data.decimals ?? 4;
        const bid = parseFloat(data.buyPrice) / Math.pow(10, decimals);
        const ask = parseFloat(data.sellPrice) / Math.pow(10, decimals);
        const price = parseFloat(data.price) / Math.pow(10, decimals);
        // console.log(
        //   `Processed ${symbol}: bid=${bid}, ask=${ask}, price=${price}, decimals=${decimals} `
        // );

        const prev = lastPrices[symbol];
        const change = prev !== undefined ? ((price - prev) / prev) * 100 : 0;

        // Update lastPrices AFTER calculating change
        lastPrices[symbol] = price;

        return {
          symbol,
          bid: isNaN(bid) ? 0 : bid,
          ask: isNaN(ask) ? 0 : ask,
          change: isNaN(change) ? 0 : change,
          decimal: isNaN(decimals) ? 4 : decimals,
          volume: "N/A",
        };
      });

    onUpdate(pairs);
  };

  return () => ws.close();
}

// Fetch open orders from API
export async function fetchOpenOrders(userId: string) {
  try {
    const response = await fetch("http://localhost:3200/api/v1/trades/open", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    return data.trades.map((trade: any) => ({
      id: trade.orderId,
      symbol: `${trade.asset}/USDT`, // Convert asset to symbol format
      type: trade.type === "buy" ? "Buy" : "Sell",
      margin: trade.margin / 100, // Convert from decimal 2 to regular number
      openPrice: trade.openPrice / 10000, // Convert from decimal 4 to regular number
      leverage: trade.leverage,
      status: "Active",
      timestamp: Date.now(),
    }));
  } catch (error) {
    console.error("Failed to fetch open orders:", error);
    return [];
  }
}

// Fetch closed orders from API
export async function fetchClosedOrders(userId: string) {
  try {
    const response = await fetch("http://localhost:3200/api/v1/trades", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    return data.trades.map((trade: any) => ({
      id: trade.orderId,
      symbol: `${trade.asset}/USDT`, // Convert asset to symbol format
      type: trade.type === "buy" ? "Buy" : "Sell",
      margin: trade.margin / 100, // Convert from decimal 2 to regular number
      openPrice: trade.openPrice / 10000, // Convert from decimal 4 to regular number
      closePrice: trade.closePrice / 10000, // Convert from decimal 4 to regular number
      leverage: trade.leverage,
      pnl: trade.pnl / 100, // Convert from decimal 2 to regular number
      status: "Closed",
      timestamp: Date.now(),
    }));
  } catch (error) {
    console.error("Failed to fetch closed orders:", error);
    return [];
  }
}

// Fetch orders data (combines open and closed orders)
export async function fetchOrders(userId: string) {
  try {
    const [openOrders, closedOrders] = await Promise.all([
      fetchOpenOrders(userId),
      fetchClosedOrders(userId),
    ]);

    return {
      open: openOrders,
      pending: [], // No pending orders in your API, keeping empty array
      closed: closedOrders,
    };
  } catch (error) {
    console.error("Failed to fetch orders:", error);
    return {
      open: [],
      pending: [],
      closed: [],
    };
  }
}
// Fetch candlestick data from Binance
export async function fetchKlines(
  symbol: string,
  interval = "1m",
  limit = 140
) {
  const binanceSymbol = symbol.replace("/", "");
  const url = `https://api.binance.com/api/v3/klines?symbol=${binanceSymbol}&interval=${interval}&limit=${limit}`;
  const response = await fetch(url);
  const klines = await response.json();
  return klines.map((k: any) => ({
    time: k[0] / 1000,
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
  }));
}

// Dummy WebSocket-like subscription for chart data
export function subscribeChartData(
  symbol: string,
  initialData: any[],
  onUpdate: (data: any[]) => void,
  intervalStr = "1m"
) {
  let data = [...initialData];
  // Parse interval string to seconds
  const intervalMap: Record<string, number> = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "1h": 3600,
    "1d": 86400,
  };
  const intervalSec = intervalMap[intervalStr] || 60;
  const tick = () => {
    const now = Math.floor(Date.now() / 1000);
    const last = data[data.length - 1];
    if (last && now - last.time < intervalSec) {
      // Mutate last candle
      last.close += (Math.random() - 0.5) * last.close * 0.002;
      last.high = Math.max(
        last.high,
        last.close + Math.random() * last.close * 0.001
      );
      last.low = Math.min(
        last.low,
        last.close - Math.random() * last.close * 0.001
      );
      data[data.length - 1] = { ...last };
    } else {
      // Add new candle
      const base = last ? last.close : 100;
      const newCandle = {
        time: now,
        open: base,
        high: base + Math.random() * base * 0.002,
        low: base - Math.random() * base * 0.002,
        close: base + (Math.random() - 0.5) * base * 0.004,
      };
      data.push(newCandle);
      if (data.length > 100) data = data.slice(-100);
    }
    onUpdate([...data]);
  };
  const interval = setInterval(tick, 1000);
  // Uncomment and replace with your real WebSocket logic later
  //   //   /*
  //   const ws = new WebSocket("wss://localhost:8180");
  //   ws.onopen = () => {
  //     ws.send(JSON.stringify({ message: "SUBSCRIBE" }));
  //   };
  //   ws.onclose = () => {
  //     ws.close();
  //   };
  //   ws.onerror = (error) => {
  //     console.error("WebSocket error:", error);
  //   };
  //   ws.onmessage = (event) => {
  //     const newData = JSON.parse(event.data);
  //     onUpdate(newData);
  //   };
  //   return () => ws.close();
  //   //   */
  return () => clearInterval(interval);
}

// Create a new order
export async function createOrder(orderData: {
  userId: string;
  type: "buy" | "sell";
  margin: number;
  leverage: number;
  asset: string;
}) {
  try {
    const response = await fetch("http://localhost:3200/api/v1/trade", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(orderData),
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || "Failed to create order");
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error("Failed to create order:", error);
    throw error;
  }
}
