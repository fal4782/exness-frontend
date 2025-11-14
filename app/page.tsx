/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Settings,
  User,
  Bell,
} from "lucide-react";
import {
  CandlestickData,
  CandlestickSeries,
  createChart,
  IChartApi,
  Time,
} from "lightweight-charts";

import {
  //   initialCurrencyPairs,
  subscribeMarketData,
  fetchOrders,
  fetchKlines,
  subscribeChartData,
  CurrencyPair,
  createOrder,
} from "./api";

export default function Home() {
  const [selectedSymbol, setSelectedSymbol] = useState("BTC/USDT");
  const [activeOrderTab, setActiveOrderTab] = useState("open");
  const [tradeType, setTradeType] = useState("buy");
  const [volume, setVolume] = useState("100");
  const [leverage, setLeverage] = useState("10x");
  const [balance, setBalance] = useState<number | undefined>();
  const [realTimePrices, setRealTimePrices] = useState({});

  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candlestickSeriesRef = useRef<any | null>(null);

  const [currencyPairs, setCurrencyPairs] = useState<CurrencyPair[]>([]);
  const [orders, setOrders] = useState({
    open: [],
    pending: [],
    closed: [],
  });

  // Static user ID for testing (replace with actual auth later)
  const STATIC_USER_ID = "user123";

  // Subscribe to market data via simulated WS
  useEffect(() => {
    const unsubscribe = subscribeMarketData((updates) => {
      setCurrencyPairs((prevPairs) => {
        // Merge updates into previous pairs, preserving order
        const merged = prevPairs.map((pair) => {
          const update = updates.find((u) => u.symbol === pair.symbol);
          if (update) {
            // Fallback: If change is 0 and we have previous price, recalculate
            if (
              update.change === 0 &&
              typeof pair.bid === "number" &&
              pair.bid !== 0 &&
              update.bid !== pair.bid
            ) {
              const change = ((update.bid - pair.bid) / pair.bid) * 100;
              return { ...pair, ...update, change };
            }
            return { ...pair, ...update };
          }
          return pair;
        });
        // Add any new symbols from updates not in prevPairs
        updates.forEach((u) => {
          if (
            u.symbol &&
            !prevPairs.find((p) => p.symbol === u.symbol) &&
            typeof u.bid === "number" &&
            typeof u.ask === "number"
          ) {
            merged.push(u);
          }
        });
        // If no previous pairs, just use updates
        return merged.length ? merged : updates;
      });
    });
    return unsubscribe;
  }, []);

  // Fetch orders from API
  useEffect(() => {
    const loadOrders = async () => {
      const ordersData = await fetchOrders(STATIC_USER_ID);
      setOrders(ordersData);
    };

    loadOrders();

    // Optionally, set up polling to refresh orders periodically
    const interval = setInterval(loadOrders, 10000); // Refresh every 10 seconds

    return () => clearInterval(interval);
  }, []);

  // Chart data effect using fetchKlines from api.ts and subscribeChartData for live updates
  useEffect(() => {
    let unsubscribeChart: (() => void) | undefined;

    const fetchAndSubscribe = async () => {
      const initialData = await fetchKlines(selectedSymbol);
      if (candlestickSeriesRef.current) {
        candlestickSeriesRef.current.setData(initialData);
        unsubscribeChart = subscribeChartData(
          selectedSymbol,
          initialData,
          (data) => {
            if (candlestickSeriesRef.current) {
              candlestickSeriesRef.current.setData(data);
            }
          }
        );
      }
    };

    fetchAndSubscribe();

    return () => {
      if (unsubscribeChart) unsubscribeChart();
    };
  }, [selectedSymbol]);

  // Initialize chart
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height: 320,
      layout: {
        background: { color: "#0f172a" },
        textColor: "#94a3b8",
      },
      grid: {
        vertLines: { color: "#334155" },
        horzLines: { color: "#334155" },
      },
      crosshair: {
        mode: 1,
      },
      rightPriceScale: {
        borderColor: "#334155",
      },
      timeScale: {
        borderColor: "#334155",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#26a69a",
      downColor: "#ef5350",
      borderVisible: false,
      wickUpColor: "#26a69a",
      wickDownColor: "#ef5350",
    });

    chartRef.current = chart;
    candlestickSeriesRef.current = candlestickSeries;

    // Handle resize
    const handleResize = () => {
      if (chartContainerRef.current && chart) {
        chart.applyOptions({
          width: chartContainerRef.current.clientWidth,
        });
      }
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      if (chart) {
        chart.remove();
      }
    };
  }, []);

  // Calculate PnL for active orders
  const calculatePnL = (order: any) => {
    const currentPair = currencyPairs.find((p) => p.symbol === order.symbol);
    if (!currentPair) return 0;

    const currentPrice =
      order.type === "Buy" ? currentPair.bid : currentPair.ask;
    const openPrice = order.openPrice;
    const margin = order.margin;
    const leverage = order.leverage || 1;

    let pnl;
    if (order.type === "Buy") {
      pnl = (currentPrice - openPrice) * margin * leverage;
    } else {
      pnl = (openPrice - currentPrice) * margin * leverage;
    }

    return pnl;
  };

  // Calculate total PnL and update balance
  const getTotalPnL = () => {
    return orders.open.reduce((total, order) => {
      return total + calculatePnL(order);
    }, 0);
  };

  const currentBalance = balance! + getTotalPnL();

  const leverageOptions = ["5x", "10x", "20x", "100x"];

  //   const formatPrice = (price: any) => {
  //     if (price < 1) {
  //       return price.toFixed(4);
  //     } else if (price < 100) {
  //       return price.toFixed(2);
  //     } else {
  //       return price.toFixed(0);
  //     }
  //   };

  const formatPrice = (price: number, decimals: number) => {
    return price.toFixed(decimals);
  };

  const formatCurrency = (amount: any) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  // Place Buy/Sell Order handler
  const onPlaceOrder = async () => {
    const currentPair = currencyPairs.find((p) => p.symbol === selectedSymbol);
    if (!currentPair) {
      alert("Please select a valid trading pair");
      return;
    }

    const marginAmount = parseFloat(volume);
    if (isNaN(marginAmount) || marginAmount <= 0) {
      alert("Please enter a valid margin amount");
      return;
    }

    if (marginAmount > currentBalance) {
      alert("Insufficient balance");
      return;
    }

    try {
      // Extract asset from symbol (e.g., "BTC/USDT" -> "BTC")
      const asset = selectedSymbol.split("/")[0];

      const orderData = {
        userId: STATIC_USER_ID,
        type: tradeType as "buy" | "sell",
        margin: Math.round(marginAmount * 100), // Convert to decimal 2 format (API expects cents)
        leverage: parseInt(leverage.replace("x", "")),
        asset: asset,
      };

      const result = await createOrder(orderData);

      if (result.orderId) {
        alert(`Order placed successfully! Order ID: ${result.orderId}`);

        // Update local balance immediately for better UX
        setBalance((prevBalance) => prevBalance! - marginAmount);

        // Refresh orders after placing the order
        const updatedOrders = await fetchOrders(STATIC_USER_ID);
        setOrders(updatedOrders);

        // Reset form
        setVolume("100");
      }
    } catch (error) {
      console.error("Failed to place order:", error);
      alert(
        `Failed to place order: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-900 text-white">
      {/* Header */}
      <div className="bg-slate-800 border-b border-slate-700 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-6">
            <h1 className="text-2xl font-bold text-blue-400">
              CryptoTrade Pro
            </h1>
            <nav className="flex space-x-6">
              <a
                href="#"
                className="text-gray-300 hover:text-white transition-colors"
              >
                Trading
              </a>
              <a
                href="#"
                className="text-gray-300 hover:text-white transition-colors"
              >
                Portfolio
              </a>
              <a
                href="#"
                className="text-gray-300 hover:text-white transition-colors"
              >
                Markets
              </a>
              <a
                href="#"
                className="text-gray-300 hover:text-white transition-colors"
              >
                History
              </a>
            </nav>
          </div>
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2 bg-slate-700 px-4 py-2 rounded-lg">
              <Wallet className="w-5 h-5 text-green-400" />
              <span className="text-sm font-semibold">
                Balance: {formatCurrency(currentBalance)} USD
              </span>
              {getTotalPnL() !== 0 && (
                <span
                  className={`text-xs px-2 py-1 rounded ${
                    getTotalPnL() > 0
                      ? "bg-green-600/20 text-green-400"
                      : "bg-red-600/20 text-red-400"
                  }`}
                >
                  {getTotalPnL() > 0 ? "+" : ""}
                  {formatCurrency(getTotalPnL())}
                </span>
              )}
            </div>
            <button className="p-2 bg-slate-700 rounded-lg hover:bg-slate-600 transition-colors">
              <Bell className="w-5 h-5" />
            </button>
            <button className="p-2 bg-slate-700 rounded-lg hover:bg-slate-600 transition-colors">
              <Settings className="w-5 h-5" />
            </button>
            <button className="p-2 bg-slate-700 rounded-lg hover:bg-slate-600 transition-colors">
              <User className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-1">
        {/* Column 1: Market Data Table */}
        <div className="w-1/4 bg-slate-800 border-r border-slate-700 p-4">
          <h2 className="text-lg font-semibold mb-4 text-gray-200">Markets</h2>
          <div className="space-y-1">
            <div className="grid grid-cols-4 gap-2 text-xs font-semibold text-gray-400 pb-2 border-b border-slate-600">
              <span>Symbol</span>
              <span>Bid</span>
              <span>Ask</span>
              <span>Change</span>
            </div>
            {currencyPairs.map((pair) => (
              <div
                key={pair.symbol}
                className={`grid grid-cols-4 gap-2 p-3 rounded-lg cursor-pointer transition-all ${
                  selectedSymbol === pair.symbol
                    ? "bg-blue-600/20 border border-blue-500"
                    : "bg-slate-700/50 hover:bg-slate-700"
                }`}
                onClick={() => setSelectedSymbol(pair.symbol)}
              >
                <div className="font-semibold text-white">{pair.symbol}</div>
                <div className="text-green-400 text-sm">
                  ${formatPrice(pair.bid, pair.decimal)}
                </div>
                <div className="text-red-400 text-sm">
                  ${formatPrice(pair.ask, pair.decimal)}
                </div>
                <div
                  className={`text-sm flex items-center ${
                    pair.change > 0 ? "text-green-400" : "text-red-400"
                  }`}
                >
                  {pair.change > 0 ? (
                    <TrendingUp className="w-3 h-3 mr-1" />
                  ) : (
                    <TrendingDown className="w-3 h-3 mr-1" />
                  )}
                  {/* Show two decimals, but if abs(change) < 0.01, show "<0.01%" */}
                  {
                    //   Math.abs(pair.change) >= 0.01
                    //     ?
                    Math.abs(pair.change).toFixed(pair.decimal)
                    // : "<0.01"
                  }
                  %
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Column 2: Chart and Orders */}
        <div className="w-1/2 bg-slate-900 flex flex-col">
          {/* Trading Chart */}
          <div className=" bg-slate-800 m-4 rounded-lg p-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-semibold text-white">
                {selectedSymbol}
              </h3>
              <div className="flex space-x-2 text-sm">
                <span className="text-gray-400">24h Volume:</span>
                <span className="text-white font-semibold">
                  {
                    currencyPairs.find((p) => p.symbol === selectedSymbol)
                      ?.volume
                  }
                </span>
              </div>
            </div>
            {/* Lightweight Charts Container */}
            <div
              ref={chartContainerRef}
              className="bg-slate-900 rounded-lg border border-slate-600"
              style={{ height: "320px" }}
            />
          </div>

          {/* Orders Section */}
          <div className="bg-slate-800 m-4 rounded-lg p-4 flex-1">
            <div className="flex space-x-1 mb-4">
              {["open", "pending", "closed"].map((tab) => (
                <button
                  key={tab}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    activeOrderTab === tab
                      ? "bg-blue-600 text-white"
                      : "bg-slate-700 text-gray-300 hover:bg-slate-600"
                  }`}
                  onClick={() => setActiveOrderTab(tab)}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)} Orders
                </button>
              ))}
            </div>
            <div className="space-y-2">
              {orders[activeOrderTab as keyof typeof orders].map(
                (order: any) => {
                  const currentPair = currencyPairs.find(
                    (p) => p.symbol === order.symbol
                  );
                  const currentPrice = currentPair
                    ? order.type === "Buy"
                      ? currentPair.bid
                      : currentPair.ask
                    : 0;
                  const pnl =
                    order.status === "Closed" ? order.pnl : calculatePnL(order);

                  return (
                    <div
                      key={order.id}
                      className="bg-slate-700/50 p-3 rounded-lg"
                    >
                      <div className="flex justify-between items-center mb-2">
                        <div className="flex items-center space-x-3">
                          <span className="font-semibold text-white">
                            {order.symbol}
                          </span>
                          <span
                            className={`px-2 py-1 rounded text-xs ${
                              order.type === "Buy"
                                ? "bg-green-600/20 text-green-400"
                                : "bg-red-600/20 text-red-400"
                            }`}
                          >
                            {order.type}
                          </span>
                          <span className="text-gray-300 text-sm">
                            ${order.margin}
                          </span>
                          {order.leverage && (
                            <span className="text-blue-400 text-xs px-2 py-1 bg-blue-600/20 rounded">
                              {order.leverage}x
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-2 py-1 rounded text-xs ${
                            order.status === "Active"
                              ? "bg-green-600/20 text-green-400"
                              : order.status === "Closed"
                              ? "bg-gray-600/20 text-gray-400"
                              : "bg-yellow-600/20 text-yellow-400"
                          }`}
                        >
                          {order.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div>
                          <div className="text-gray-400 text-xs">
                            Open Price
                          </div>
                          <div className="text-white font-medium">
                            $
                            {formatPrice(
                              order.openPrice,
                              currentPair?.decimal || 4
                            )}
                          </div>
                        </div>
                        <div>
                          <div className="text-gray-400 text-xs">
                            Current Price
                          </div>
                          <div className="text-white font-medium">
                            {order.status === "Closed"
                              ? `${formatPrice(
                                  order.closePrice,
                                  currentPair?.decimal || 4
                                )}`
                              : `${formatPrice(
                                  currentPrice,
                                  currentPair?.decimal || 4
                                )}`}
                          </div>
                        </div>
                      </div>

                      <div className="mt-2 pt-2 border-t border-slate-600">
                        <div className="flex justify-between items-center">
                          <span className="text-gray-400 text-xs">P&L</span>
                          <span
                            className={`font-bold ${
                              pnl > 0
                                ? "text-green-400"
                                : pnl < 0
                                ? "text-red-400"
                                : "text-gray-400"
                            }`}
                          >
                            {pnl > 0 ? "+" : ""}
                            {formatCurrency(pnl)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </div>
        </div>

        {/* Column 3: Trading Panel */}
        <div className="w-1/4 bg-slate-800 border-l border-slate-700 p-4">
          <h2 className="text-lg font-semibold mb-4 text-gray-200">
            Trade {selectedSymbol}
          </h2>

          {/* Buy/Sell Toggle */}
          <div className="flex mb-6">
            <button
              className={`flex-1 py-3 text-center font-semibold transition-colors ${
                tradeType === "buy"
                  ? "bg-green-600 text-white"
                  : "bg-slate-700 text-gray-300 hover:bg-slate-600"
              }`}
              onClick={() => setTradeType("buy")}
            >
              <div>BUY</div>
              <div className="text-xs font-normal mt-1">
                $
                {formatPrice(
                  currencyPairs.find((p) => p.symbol === selectedSymbol)?.ask ||
                    0,
                  currencyPairs.find((p) => p.symbol === selectedSymbol)
                    ?.decimal || 4
                )}
              </div>
            </button>
            <button
              className={`flex-1 py-3 text-center font-semibold transition-colors ${
                tradeType === "sell"
                  ? "bg-red-600 text-white"
                  : "bg-slate-700 text-gray-300 hover:bg-slate-600"
              }`}
              onClick={() => setTradeType("sell")}
            >
              <div>SELL</div>
              <div className="text-xs font-normal mt-1">
                $
                {formatPrice(
                  currencyPairs.find((p) => p.symbol === selectedSymbol)?.bid ||
                    0,
                  currencyPairs.find((p) => p.symbol === selectedSymbol)
                    ?.decimal || 4
                )}
              </div>
            </button>
          </div>

          {/* Volume Input */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Margin (USD)
            </label>
            <div className="relative">
              <input
                type="text"
                value={volume}
                onChange={(e) => setVolume(e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-4 py-3 text-white placeholder-gray-400 focus:border-blue-500 focus:outline-none"
                placeholder="Enter amount"
              />
              <div className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 text-sm">
                USD
              </div>
            </div>
            <div className="flex space-x-2 mt-2">
              {["25%", "50%", "75%", "100%"].map((percent) => (
                <button
                  key={percent}
                  className="flex-1 py-1 text-xs bg-slate-700 text-gray-300 rounded hover:bg-slate-600 transition-colors"
                  onClick={() => {
                    const percentValue = parseInt(percent) / 100;
                    setVolume((currentBalance * percentValue).toFixed(2));
                  }}
                >
                  {percent}
                </button>
              ))}
            </div>
          </div>

          {/* Leverage Selection */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Leverage
            </label>
            <div className="grid grid-cols-4 gap-2">
              {leverageOptions.map((lev) => (
                <button
                  key={lev}
                  className={`py-2 text-center rounded-lg font-semibold transition-colors ${
                    leverage === lev
                      ? "bg-blue-600 text-white"
                      : "bg-slate-700 text-gray-300 hover:bg-slate-600"
                  }`}
                  onClick={() => setLeverage(lev)}
                >
                  {lev}
                </button>
              ))}
            </div>
          </div>

          {/* Order Summary */}
          <div className="mb-6 bg-slate-700/50 p-4 rounded-lg">
            <h4 className="text-sm font-semibold text-gray-300 mb-2">
              Order Summary
            </h4>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-400">Market Price:</span>
                <span className="text-white">
                  $
                  {formatPrice(
                    currencyPairs.find((p) => p.symbol === selectedSymbol)?.[
                      tradeType === "buy" ? "ask" : "bid"
                    ] || 0,
                    currencyPairs.find((p) => p.symbol === selectedSymbol)
                      ?.decimal || 4
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Margin:</span>
                <span className="text-white">${volume} USD</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Leverage:</span>
                <span className="text-white">{leverage}</span>
              </div>
              <div className="flex justify-between font-semibold border-t border-slate-600 pt-2">
                <span className="text-gray-400">Position Size:</span>
                <span className="text-white">
                  $
                  {(
                    parseFloat(volume) * parseInt(leverage.replace("x", ""))
                  ).toLocaleString()}{" "}
                  USD
                </span>
              </div>
            </div>
          </div>

          {/* Execute Trade Button */}
          <button
            className={`w-full py-4 rounded-lg font-bold text-lg transition-all transform hover:scale-105 ${
              tradeType === "buy"
                ? "bg-gradient-to-r from-green-600 to-green-500 hover:from-green-500 hover:to-green-400"
                : "bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400"
            } text-white shadow-lg`}
            onClick={onPlaceOrder}
          >
            {tradeType === "buy" ? "PLACE BUY ORDER" : "PLACE SELL ORDER"}
          </button>

          {/* Risk Warning */}
          <div className="mt-4 text-xs text-gray-500 text-center">
            <p>
              Trading involves substantial risk. Only trade with funds you can
              afford to lose.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
