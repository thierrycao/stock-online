const SYMBOL_MAP = {
  'KRX:000660': '000660.KS',
  'KRX:005930': '005930.KS',
  'KRX:KOSPI': '^KS11',
  'HKEX:7709': '7709.HK',
  'HKEX:7747': '7747.HK'
};

function toYahooSymbol(input) {
  const raw = String(input || '').trim().toUpperCase();
  if (!raw) return '';
  if (SYMBOL_MAP[raw]) return SYMBOL_MAP[raw];
  if (raw === 'KOSPI' || raw === '^KS11') return '^KS11';
  if (/^KRX:\d{6}$/.test(raw)) return `${raw.slice(4)}.KS`;
  if (/^HKEX:\d{1,5}$/.test(raw)) return `${raw.slice(5).replace(/^0+/, '')}.HK`;
  if (/^\d{6}$/.test(raw)) return `${raw}.KS`;
  if (/^\d{4,5}$/.test(raw)) return `${raw.replace(/^0+/, '')}.HK`;
  return raw.replace(/^NASDAQ:/, '').replace(/^NYSE:/, '').replace(/^AMEX:/, '');
}

function fromYahooSymbol(yahoo, original) {
  const raw = String(original || '').trim().toUpperCase();
  if (raw.includes(':')) return raw;
  if (yahoo === '^KS11') return 'KRX:KOSPI';
  if (yahoo.endsWith('.KS')) return `KRX:${yahoo.replace('.KS', '')}`;
  if (yahoo.endsWith('.HK')) return `HKEX:${yahoo.replace('.HK', '')}`;
  return raw || yahoo;
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*'
    },
    body: JSON.stringify(body)
  };
}

const RANGE_CONFIG = {
  '1d': { range: '1d', interval: '1m' },
  '5d': { range: '5d', interval: '5m' },
  '1mo': { range: '1mo', interval: '30m' },
  '6mo': { range: '6mo', interval: '1d' }
};

function getRangeConfig(params = {}) {
  const requestedRange = String(params.range || '1d').toLowerCase();
  const base = RANGE_CONFIG[requestedRange] || RANGE_CONFIG['1d'];
  const requestedInterval = String(params.interval || base.interval).toLowerCase();
  return {
    range: base.range,
    interval: /^[0-9]+(m|h|d|wk|mo)$/.test(requestedInterval) ? requestedInterval : base.interval
  };
}

function movingAverage(values, size) {
  return values.map((_, index) => {
    if (index + 1 < size) return null;
    const window = values.slice(index + 1 - size, index + 1);
    if (window.some(value => !Number.isFinite(value))) return null;
    return window.reduce((sum, value) => sum + value, 0) / size;
  });
}

async function fetchQuote(original, options = {}) {
  const yahoo = toYahooSymbol(original);
  if (!yahoo) return null;
  const { range, interval } = getRangeConfig(options);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahoo)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
  const response = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 StockOnline/1.0' }
  });
  if (!response.ok) throw new Error(`${yahoo} ${response.status}`);
  const data = await response.json();
  const result = data.chart?.result?.[0];
  const error = data.chart?.error;
  if (!result || error) throw new Error(error?.description || `No data for ${yahoo}`);

  const meta = result.meta || {};
  const timestamps = result.timestamp || [];
  const quote = result.indicators?.quote?.[0] || {};
  const closes = quote.close || [];
  const opens = quote.open || [];
  const highs = quote.high || [];
  const lows = quote.low || [];
  const volumes = quote.volume || [];
  const ma5 = movingAverage(closes, 5);
  const ma20 = movingAverage(closes, 20);
  const points = timestamps.map((time, index) => ({
    time,
    close: closes[index],
    open: opens[index],
    high: highs[index],
    low: lows[index],
    volume: volumes[index],
    ma5: ma5[index],
    ma20: ma20[index]
  })).filter(point => Number.isFinite(point.close));
  const price = Number.isFinite(meta.regularMarketPrice) ? meta.regularMarketPrice : points.at(-1)?.close;
  const previous = Number.isFinite(meta.previousClose) ? meta.previousClose : meta.chartPreviousClose;
  const change = Number.isFinite(price) && Number.isFinite(previous) ? price - previous : null;
  const changePercent = Number.isFinite(change) && previous ? change / previous * 100 : null;

  return {
    input: original,
    symbol: fromYahooSymbol(yahoo, original),
    yahooSymbol: yahoo,
    name: meta.longName || meta.shortName || fromYahooSymbol(yahoo, original),
    price,
    previousClose: previous ?? null,
    change,
    changePercent,
    currency: meta.currency || '',
    exchange: meta.fullExchangeName || meta.exchangeName || '',
    marketTime: meta.regularMarketTime || points.at(-1)?.time || null,
    range,
    interval,
    points: points.slice(-260)
  };
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, { ok: true });
  const symbols = String(event.queryStringParameters?.symbols || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
    .slice(0, 30);

  if (!symbols.length) return json(400, { error: 'Missing symbols' });

  const options = getRangeConfig(event.queryStringParameters || {});
  const settled = await Promise.allSettled(symbols.map(symbol => fetchQuote(symbol, options)));
  const quotes = [];
  const errors = [];
  settled.forEach((item, index) => {
    if (item.status === 'fulfilled' && item.value) quotes.push(item.value);
    else errors.push({ symbol: symbols[index], message: item.reason?.message || 'Fetch failed' });
  });
  return json(200, { quotes, errors, serverTime: Date.now() });
};
