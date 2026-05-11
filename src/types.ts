/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface MarketData {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  value?: number;
}

export interface WhaleAlert {
  id: string;
  symbol: string;
  name: string;
  type: 'INSTITUTIONAL_BUY' | 'INSIDER_BUY' | 'CEASED';
  entity: string;
  volume: string;
  date: string;
  price?: number;
}

export interface Order {
  id: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  price: number;
  quantity: number;
  status: 'PENDING' | 'FILLED' | 'CANCELLED';
  timestamp: string;
}

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  time: string;
  sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
}
