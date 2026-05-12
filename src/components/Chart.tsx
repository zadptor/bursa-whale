import { useEffect, useRef } from "react";
import { createChart, ColorType, CandlestickSeries, LineSeries, HistogramSeries, IChartApi, ISeriesApi } from "lightweight-charts";
import { MarketData } from "../types";

interface ChartProps {
  data: MarketData[];
  lastUpdate?: MarketData;
  showRSI?: boolean;
  colors?: {
    backgroundColor?: string;
    lineColor?: string;
    textColor?: string;
  };
}

const calculateRSI = (data: MarketData[], period = 14) => {
  if (data.length <= period) return [];

  let gainSum = 0;
  let lossSum = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = data[index].close - data[index - 1].close;
    if (change >= 0) gainSum += change;
    else lossSum -= change;
  }

  let averageGain = gainSum / period;
  let averageLoss = lossSum / period;
  const rsi = [];

  for (let index = period; index < data.length; index += 1) {
    if (index > period) {
      const change = data[index].close - data[index - 1].close;
      const gain = Math.max(change, 0);
      const loss = Math.max(-change, 0);
      averageGain = ((averageGain * (period - 1)) + gain) / period;
      averageLoss = ((averageLoss * (period - 1)) + loss) / period;
    }

    const value = averageLoss === 0 ? 100 : 100 - (100 / (1 + averageGain / averageLoss));
    rsi.push({ time: data[index].time, value });
  }

  return rsi;
};

export const Chart = (props: ChartProps) => {
  const {
    data,
    lastUpdate,
    showRSI = true,
    colors: {
      backgroundColor = "transparent",
      textColor = "#8b949e",
    } = {},
  } = props;

  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  // Initialize Chart
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: backgroundColor },
        textColor,
        fontFamily: "'JetBrains Mono', monospace",
      },
      grid: {
        vertLines: { color: "#30363d" },
        horzLines: { color: "#30363d" },
      },
      width: chartContainerRef.current.clientWidth,
      height: 400,
      timeScale: {
        timeVisible: true,
        secondsVisible: false,
        borderColor: "#30363d",
      },
      rightPriceScale: {
        borderColor: "#30363d",
      },
    });

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#2ea043",
      downColor: "#f85149",
      borderVisible: false,
      wickUpColor: "#2ea043",
      wickDownColor: "#f85149",
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      color: "#26a69a",
      priceFormat: {
        type: "volume",
      },
      priceScaleId: "volume",
    });

    chart.priceScale("volume").applyOptions({
      scaleMargins: {
        top: 0.8,
        bottom: 0,
      },
    });

    const rsiSeries = chart.addSeries(LineSeries, {
      color: "#2962FF",
      lineWidth: 1,
      priceScaleId: "rsi", // Separate scale
    });

    // Configure RSI scale
    chart.priceScale("rsi").applyOptions({
      scaleMargins: {
        top: 0.85, // Position RSI even lower or overlap
        bottom: 0,
      },
      borderColor: "#30363d",
      visible: false,
    });

    chartRef.current = chart;
    seriesRef.current = candlestickSeries;
    volumeSeriesRef.current = volumeSeries;
    rsiSeriesRef.current = rsiSeries;

    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      chart.remove();
    };
  }, []);

  // Sync Data
  useEffect(() => {
    if (!seriesRef.current || !rsiSeriesRef.current || !volumeSeriesRef.current) return;

    seriesRef.current.setData(data as any);
    if (data.length > 0) {
      chartRef.current?.timeScale().fitContent();
    }
    
    const volumeData = data.map(d => ({
      time: d.time,
      value: d.volume || 0,
      color: d.close >= d.open ? "#2ea04333" : "#f8514933",
    }));
    volumeSeriesRef.current.setData(volumeData as any);

    if (showRSI) {
      rsiSeriesRef.current.setData(calculateRSI(data) as any);
      chartRef.current?.priceScale("rsi").applyOptions({ visible: true });
    } else {
      chartRef.current?.priceScale("rsi").applyOptions({ visible: false });
    }
  }, [data, showRSI]);

  // Real-time update
  useEffect(() => {
    if (seriesRef.current && lastUpdate) {
      seriesRef.current.update(lastUpdate as any);
      
      if (volumeSeriesRef.current) {
        volumeSeriesRef.current.update({
          time: lastUpdate.time,
          value: lastUpdate.volume || 0,
          color: lastUpdate.close >= lastUpdate.open ? "#2ea04333" : "#f8514933",
        } as any);
      }
    }
  }, [lastUpdate]);

  return <div className="w-full h-full min-h-[400px]" ref={chartContainerRef} />;
};
