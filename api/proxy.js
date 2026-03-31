const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const imageUrl = req.query.url;
  if (!imageUrl) {
    return res.status(400).send('Missing url parameter');
  }

  const allowedDomains = [
    'img.zitiewang.com',
    'c.cidianwang.com',
    'www.cidianwang.com'
  ];

  try {
    const urlObj = new URL(imageUrl);
    if (!allowedDomains.includes(urlObj.hostname)) {
      return res.status(403).send('Domain not allowed');
    }
  } catch {
    return res.status(400).send('Invalid URL');
  }

  const refererMap = {
    'img.zitiewang.com': 'https://www.zitiewang.com/shufazidian/',
    'c.cidianwang.com': 'https://www.cidianwang.com/',
    'www.cidianwang.com': 'https://www.cidianwang.com/',
  };
  const hostname = new URL(imageUrl).hostname;
  const referer = refererMap[hostname] || 'https://www.zitiewang.com/';

  try {
    const resp = await axios.get(imageUrl, {
      headers: {
        'User-Agent': UA,
        'Referer': referer,
        'Accept': 'image/webp,image/apng,image/*,*/*;q=0.8'
      },
      responseType: 'arraybuffer',
      timeout: 10000
    });

    const contentType = resp.headers['content-type'] || 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(resp.data);
  } catch (err) {
    console.error('[Proxy] Error:', err.message);
    res.status(502).send('Failed to fetch image');
  }
};
