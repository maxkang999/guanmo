const axios = require('axios');
const cheerio = require('cheerio');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8';
const ACCEPT_LANG = 'zh-CN,zh;q=0.9,en;q=0.8';

const FAMOUS_CALLIGRAPHERS = [
  '王羲之', '怀素', '张旭', '孙过庭', '黄庭坚', '米芾',
  '王铎', '赵孟頫', '祝允明', '文徵明', '董其昌', '苏轼',
  '鲜于枢', '邓文原', '康里巎巎', '宋克', '傅山', '张瑞图',
  '倪瓒', '杨维桢', '徐渭', '陈淳', '王宠', '高二适',
  '林散之', '于右任', '毛泽东', '沈尹默', '启功', '沙孟海'
];

async function fetchFromZitiewang(char) {
  const results = [];
  try {
    const resp = await axios.get('https://www.zitiewang.com/search/', {
      params: { m: '2', q: char, y: '3' },
      headers: {
        'User-Agent': UA,
        'Accept': ACCEPT,
        'Accept-Language': ACCEPT_LANG,
        'Referer': 'https://www.zitiewang.com/shufazidian/',
        'Origin': 'https://www.zitiewang.com'
      },
      timeout: 12000
    });

    const $ = cheerio.load(resp.data);

    $('ul li').each(function () {
      const el = $(this);
      const img = el.find('img.lazyload, img[data-src]');
      if (img.length === 0) return;

      const dataSrc = img.attr('data-src') || img.attr('data-original') || '';
      if (!dataSrc) return;
      if (!dataSrc.includes('/shufa/cs/')) return;

      const alt = img.attr('alt') || '';
      let calligrapher = '';
      let source = '';

      const altMatch = alt.match(/^(.+?)写的草书/);
      if (altMatch) {
        calligrapher = altMatch[1].trim();
      }

      const liText = el.text().trim();
      const sourceMatch = liText.match(/出自[：:](.+)/);
      if (sourceMatch) {
        source = sourceMatch[1].trim();
      } else {
        const parts = liText.split(/\s+/);
        if (parts.length > 2) {
          const possibleSource = parts.slice(1).join(' ').replace(/^(写的|草书|书法)/g, '').trim();
          if (possibleSource.length > 2) {
            source = possibleSource;
          }
        }
      }

      if (!calligrapher) {
        const nameMatch = liText.match(/^([^\s]{2,4})\s/);
        if (nameMatch) {
          calligrapher = nameMatch[1];
        }
      }

      results.push({
        imageUrl: dataSrc,
        calligrapher: calligrapher || '佚名',
        source: source || '',
        alt: alt,
        provider: 'zitiewang'
      });
    });
  } catch (err) {
    console.error('[zitiewang] Error fetching:', char, err.message);
  }
  return results;
}

async function fetchFromCidianwang(char) {
  const results = [];

  const calligrapherPages = [
    { name: '王羲之', id: 'wangxizhi2881' },
    { name: '怀素', id: 'huaisu' },
    { name: '孙过庭', id: 'sunguoting' },
    { name: '张旭', id: 'zhangxu' },
    { name: '黄庭坚', id: 'huangtingjian' },
  ];

  try {
    const fetches = calligrapherPages.map(async ({ name, id }) => {
      try {
        const resp = await axios.get(`https://www.cidianwang.com/shufa/${id}_cs.htm`, {
          headers: {
            'User-Agent': UA,
            'Accept': ACCEPT,
            'Accept-Language': ACCEPT_LANG
          },
          timeout: 10000
        });
        return { name, html: resp.data };
      } catch (e) {
        return null;
      }
    });

    const pages = await Promise.allSettled(fetches);

    for (const page of pages) {
      if (page.status !== 'fulfilled' || !page.value) continue;
      const { name, html } = page.value;
      const $ = cheerio.load(html);

      $('a').each(function () {
        const el = $(this);
        const href = el.attr('href') || '';
        const text = el.text().trim();

        if (text === char || text.startsWith(char + ' ')) {
          const li = el.closest('li, div, td');
          if (li) {
            const img = li.find('img[data-src]');
            if (img.length > 0) {
              const dataSrc = img.attr('data-src') || '';
              if (dataSrc) {
                results.push({
                  imageUrl: dataSrc,
                  calligrapher: name,
                  source: '',
                  alt: img.attr('alt') || `${name}的草书${char}`,
                  provider: 'cidianwang'
                });
              }
            }
          }
        }
      });
    }
  } catch (err) {
    console.error('[cidianwang] Error fetching:', char, err.message);
  }
  return results;
}

module.exports = async function handler(req, res) {
  // Vercel Serverless Function 已内置 CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const char = (req.query.char || '').trim();

  if (!char || char.length !== 1) {
    return res.json({
      success: false,
      error: '请输入一个汉字',
      results: []
    });
  }

  if (!/[\u4e00-\u9fff]/.test(char)) {
    return res.json({
      success: false,
      error: '请输入一个有效的汉字',
      results: []
    });
  }

  try {
    const [zitiewangResults, cidianwangResults] = await Promise.all([
      fetchFromZitiewang(char),
      fetchFromCidianwang(char)
    ]);

    let allResults = [...zitiewangResults, ...cidianwangResults];

    const seen = new Set();
    allResults = allResults.filter(item => {
      if (seen.has(item.imageUrl)) return false;
      seen.add(item.imageUrl);
      return true;
    });

    allResults.sort((a, b) => {
      const aIdx = FAMOUS_CALLIGRAPHERS.indexOf(a.calligrapher);
      const bIdx = FAMOUS_CALLIGRAPHERS.indexOf(b.calligrapher);
      const aFamous = aIdx !== -1 ? aIdx : 999;
      const bFamous = bIdx !== -1 ? bIdx : 999;
      return aFamous - bFamous;
    });

    res.json({
      success: true,
      char: char,
      results: allResults,
      total: allResults.length,
      sources: [
        { name: '字帖网', count: zitiewangResults.length },
        { name: '词典网', count: cidianwangResults.length }
      ]
    });
  } catch (err) {
    console.error('[API] Server error:', err.message);
    res.status(500).json({
      success: false,
      error: '服务器内部错误，请稍后重试',
      results: []
    });
  }
};
