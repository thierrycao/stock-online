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

async function fetchQuote(original) {
  const yahoo = toYahooSymbol(original);
  if (!yahoo) return null;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahoo)}?interval=1m&range=1d`;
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
  const closes = result.indicators?.quote?.[0]?.close || [];
  const points = timestamps.map((time, index) => ({ time, close: closes[index] })).filter(point => Number.isFinite(point.close));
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
    points: points.slice(-160)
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

  const settled = await Promise.allSettled(symbols.map(fetchQuote));
  const quotes = [];
  const errors = [];
  settled.forEach((item, index) => {
    if (item.status === 'fulfilled' && item.value) quotes.push(item.value);
    else errors.push({ symbol: symbols[index], message: item.reason?.message || 'Fetch failed' });
  });
  return json(200, { quotes, errors, serverTime: Date.now() });
};
