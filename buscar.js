// Txatarpol: lee los anuncios de un portal y los devuelve en un formato común.
// Uso: /api/buscar?p=dba&q=saab 900 baglygte
// Solo portales cuyas normas para programas (robots.txt) permiten esa consulta. Sin saltarse bloqueos.

const limpio = s => String(s == null ? '' : s).replace(/<[^>]*>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const num = v => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const slug = s => encodeURIComponent(s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''));
const mas = s => encodeURIComponent(s).replace(/%20/g, '+');
const bloque = (h, id) => { const m = h.match(new RegExp('<script[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)</script>')); return m ? JSON.parse(m[1]) : null; };

// Listas de productos en JSON-LD (DBA, Tori, GulogGratis)
function jsonld(h) {
  const r = [];
  for (const m of h.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let j; try { j = JSON.parse(m[1]); } catch (e) { continue; }
    const l = j && (j.itemListElement || (j.mainEntity && j.mainEntity.itemListElement));
    for (const x of Array.isArray(l) ? l : []) {
      const p = x.item; if (!p || p['@type'] !== 'Product' || !p.url) continue;
      const o = p.offers || {};
      r.push({ titulo: limpio(p.name), precio: num(o.price), moneda: o.priceCurrency, url: p.url, img: Array.isArray(p.image) ? p.image[0] : p.image });
    }
  }
  return r;
}
function kleinanzeigen(h) {
  return h.split('<article').slice(1).map(a => {
    const u = a.match(/data-href="([^"]+)"/), t = a.match(/<h3[\s\S]*?<\/h3>/), i = a.match(/<img[^>]*src="([^"]+)"/);
    if (!u || !t) return null;
    const tx = limpio(a.replace(/<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>/g, '').replace(/<p[^>]*text-onSurfaceSubdued[\s\S]*?<\/p>/, ' ').replace(t[0], ' ').replace(/<[^>]*>/g, ' | '));
    const p = tx.match(/\|\s*([\d.]+)\s*€/);
    return { titulo: limpio(t[0]), precio: p ? num(p[1].replace(/\./g, '')) : null, moneda: 'EUR', url: 'https://www.kleinanzeigen.de' + u[1], img: i && limpio(i[1]), vendedor: /href="\/pro\//.test(a) ? 'profesional' : 'particular', nota: /€\s*VB/.test(tx) ? 'precio negociable' : '' };
  }).filter(Boolean);
}
const adevinta = base => h => {
  const j = bloque(h, '__NEXT_DATA__'), s = j && j.props.pageProps.searchRequestAndResponse;
  return ((s && s.listings) || []).map(x => ({
    titulo: x.title, precio: x.priceInfo && x.priceInfo.priceCents ? x.priceInfo.priceCents / 100 : null, moneda: 'EUR',
    url: x.vipUrl ? new URL(x.vipUrl, base).href : base, img: x.imageUrls && x.imageUrls[0] && x.imageUrls[0].replace(/^\/\//, 'https://'),
    nota: { FAST_BID: 'admite ofertas', MIN_BID: 'precio mínimo, admite ofertas' }[x.priceInfo && x.priceInfo.priceType] || '',
  }));
};
function subito(h) {
  const j = bloque(h, '__NEXT_DATA__');
  return ((j && j.props.pageProps.initialState.items.originalList) || []).filter(x => x.urls).map(x => {
    const p = x.features && x.features['/price'], a = x.advertiser || {};
    return { titulo: x.subject, precio: p ? num(p.values[0].key) : null, moneda: 'EUR', url: x.urls.default, img: x.images && x.images[0] && x.images[0].cdnBaseUrl + '?rule=vertical-mini-card-1x-auto', vendedor: a.company ? 'profesional' : 'particular' };
  });
}
function olx(t) {
  return (JSON.parse(t).data || []).map(x => {
    const p = (x.params || []).find(y => y.key === 'price'), v = p && p.value, f = x.photos && x.photos[0];
    return { titulo: x.title, precio: v ? num(v.value) : null, moneda: v && v.currency, url: x.url, img: f && f.link && f.link.replace('{width}', 400).replace('{height}', 300), vendedor: x.business ? 'profesional' : 'particular' };
  });
}
function olxHtml(h) {
  const m = h.match(/__PRERENDERED_STATE__\s*=\s*("(?:[^"\\]|\\.)*")/); if (!m) throw new Error('formato');
  return JSON.parse(JSON.parse(m[1])).listing.listing.ads.map(x => {
    const v = x.price && x.price.regularPrice, f = x.photos && x.photos[0];
    return { titulo: x.title, precio: v ? num(v.value) : null, moneda: v && v.currencyCode, url: x.url, img: f && String(f).replace(/;s=\d+x\d+/, ';s=400x300'), vendedor: x.isBusiness ? 'profesional' : 'particular' };
  });
}
function donedeal(h) {
  const j = bloque(h, '__NEXT_DATA__');
  return ((j && j.props.pageProps.ads) || []).map(x => ({ titulo: x.title, precio: x.priceInfo ? num(x.priceInfo.priceInEuro) : null, moneda: 'EUR', url: x.friendlyUrl, img: x.gallery && x.gallery.coverImage && x.gallery.coverImage.small }));
}
function lesanciennes(h) {
  return h.split(/c-content-product-2\s+listing/).slice(1).map(a => {
    const u = a.match(/class="c-info-list"\s+href="([^"]+)"/), t = a.match(/<h3[\s\S]*?<\/h3>/), i = a.match(/<img[^>]*?\ssrc="([^"]+)"/), p = a.match(/class="c-price[^>]*>([^<]*)</);
    return u && t ? { titulo: limpio(t[0]), precio: p ? num(p[1].replace(/&nbsp;|[^\d,]/g, '').replace(',', '.')) : null, moneda: 'EUR', url: u[1], img: i && limpio(i[1]) } : null;
  }).filter(Boolean);
}
function woo(t) {
  return JSON.parse(t).map(x => ({ titulo: limpio(x.name), precio: x.prices ? num(x.prices.price / 10 ** x.prices.currency_minor_unit) : null, moneda: x.prices && x.prices.currency_code, url: x.permalink, img: x.images && x.images[0] && (x.images[0].thumbnail || x.images[0].src), vendedor: 'profesional', ref: x.sku, nota: x.is_in_stock === false ? 'agotado' : '' }));
}

const tienda = d => ({ u: q => `https://${d}/wp-json/wc/store/v1/products?per_page=40&search=${encodeURIComponent(q)}`, f: woo });
const mercado = d => ({ u: q => `https://www.${d}/recommerce/forsale/search?q=${mas(q)}`, f: jsonld });
const PORTALES = {
  dba: mercado('dba.dk'), tori: mercado('tori.fi'),
  guloggratis: { u: q => `https://www.guloggratis.dk/kategori/q-${mas(q)}`, f: jsonld },
  kleinanzeigen: { u: q => `https://www.kleinanzeigen.de/s-autoteile-reifen/${slug(q)}/k0c223`, f: kleinanzeigen },
  marktplaats: { u: q => `https://www.marktplaats.nl/q/${mas(q)}/`, f: adevinta('https://www.marktplaats.nl') },
  '2dehands': { u: q => `https://www.2dehands.be/q/${mas(q)}/`, f: adevinta('https://www.2dehands.be') },
  subito: { u: q => `https://www.subito.it/annunci-italia/vendita/usato/?q=${mas(q)}`, f: subito },
  // OLX Polonia permite su API; Portugal y Rumanía solo la página pública
  olxpl: { u: q => `https://www.olx.pl/api/v1/offers/?offset=0&limit=40&query=${encodeURIComponent(q)}`, f: olx },
  olxpt: { u: q => `https://www.olx.pt/ads/q-${slug(q)}/`, f: olxHtml },
  olxro: { u: q => `https://www.olx.ro/oferte/q-${slug(q)}/`, f: olxHtml },
  donedeal: { u: q => `https://www.donedeal.ie/all?words=${mas(q)}`, f: donedeal },
  lesanciennes: { u: q => `https://www.lesanciennes.com/annonces/pieces-voiture/${slug(q)}/`, f: lesanciennes },
  unedesauvee: tienda('www.unedesauvee.com'), garageretro: tienda('www.garageretroricambi.com'), ochoa: tienda('desguacesochoa.com'),
};

// eBay: API oficial, opcional. Necesita EBAY_ID y EBAY_SECRET en la configuración de Vercel.
let token = null, caduca = 0;
async function ebay(q, m) {
  if (!process.env.EBAY_ID || !process.env.EBAY_SECRET) throw Object.assign(new Error('eBay sin activar'), { code: 501 });
  if (!token || Date.now() > caduca) {
    const r = await fetch('https://api.ebay.com/identity/v1/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(process.env.EBAY_ID + ':' + process.env.EBAY_SECRET).toString('base64') }, body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope') });
    if (!r.ok) throw new Error('eBay no acepta las claves');
    const j = await r.json(); token = j.access_token; caduca = Date.now() + (j.expires_in - 120) * 1000;
  }
  const r = await fetch('https://api.ebay.com/buy/browse/v1/item_summary/search?limit=40&q=' + encodeURIComponent(q.slice(0, 100)), { headers: { Authorization: 'Bearer ' + token, 'X-EBAY-C-MARKETPLACE-ID': m } });
  if (!r.ok) throw new Error('eBay ha respondido ' + r.status);
  return ((await r.json()).itemSummaries || []).map(x => ({ titulo: x.title, precio: x.price ? num(x.price.value) : null, moneda: x.price && x.price.currency, url: x.itemWebUrl, img: x.image && x.image.imageUrl, pais: x.itemLocation && x.itemLocation.country, vendedor: { INDIVIDUAL: 'particular', BUSINESS: 'profesional' }[x.seller && x.seller.sellerAccountType] || '' }));
}

module.exports = async (req, res) => {
  const u = new URL(req.url, 'http://x'), p = u.searchParams.get('p') || '', q = (u.searchParams.get('q') || '').trim().slice(0, 100);
  const enviar = (c, o) => { res.statusCode = c; res.setHeader('Content-Type', 'application/json; charset=utf-8'); if (c !== 200) res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
  if (req.headers['sec-fetch-site'] === 'cross-site') return enviar(403, { error: 'No permitido' });
  if (p === 'hola') return enviar(200, { ok: true, ebay: !!(process.env.EBAY_ID && process.env.EBAY_SECRET) });
  const e = /^ebay-(ES|FR|DE|IT|GB|NL|BE|AT|CH|PL|IE)$/.exec(p);
  if (!q || !(e || Object.hasOwn(PORTALES, p))) return enviar(400, { error: 'Faltan datos' });
  try {
    let items;
    if (e) items = await ebay(q, 'EBAY_' + e[1]);
    else {
      const s = PORTALES[p];
      const r = await fetch(s.u(q), { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Txatarpol/1.0; +https://github.com/blacklistapli/txatarpol)', Accept: 'text/html,application/json', 'Accept-Language': 'en,es;q=0.8' } });
      if (r.status === 404) items = [];
      else if (!r.ok) return enviar(502, { error: [401, 403, 429].includes(r.status) ? 'no deja leer ahora' : 'error ' + r.status });
      else items = s.f(await r.text());
    }
    // La copia guardada media hora evita repetir la misma consulta al portal
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
    enviar(200, { items: items.filter(x => x.titulo && /^https:\/\//.test(x.url || '')).slice(0, 60) });
  } catch (x) {
    enviar(x.code === 501 ? 501 : 502, { error: x.code === 501 ? x.message : x.name === 'TimeoutError' ? 'tarda demasiado' : 'ha cambiado el formato o no responde' });
  }
};
module.exports.PORTALES = PORTALES;
