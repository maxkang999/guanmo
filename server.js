const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const path = require('path');

const app = express();
const PORT = 3000;

// 静态文件服务
app.use(express.static(path.join(__dirname, 'public')));

// CORS 支持
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8';
const ACCEPT_LANG = 'zh-CN,zh;q=0.9,en;q=0.8';

// 知名草书名家列表（用于排序优先展示）
const FAMOUS_CALLIGRAPHERS = [
  '王羲之', '怀素', '张旭', '孙过庭', '黄庭坚', '米芾',
  '王铎', '赵孟頫', '祝允明', '文徵明', '董其昌', '苏轼',
  '鲜于枢', '邓文原', '康里巎巎', '宋克', '傅山', '张瑞图',
  '倪瓒', '杨维桢', '徐渭', '陈淳', '王宠', '高二适',
  '林散之', '于右任', '毛泽东', '沈尹默', '启功', '沙孟海'
];

/**
 * 数据源1: 字帖网 (zitiewang.com)
 * 搜索接口: GET /search/?m=2&q={char}&y=3
 * y=3 表示草书, m=2 表示字典模式
 * 需要 Referer 头避免"禁止站外查询"
 */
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

    // 解析结果 - 图片在 div.rxxx 类的 ul > li 中
    $('ul li').each(function () {
      const el = $(this);
      const img = el.find('img.lazyload, img[data-src]');
      if (img.length === 0) return;

      const dataSrc = img.attr('data-src') || img.attr('data-original') || '';
      if (!dataSrc) return;

      // 过滤：只保留草书图片 (URL 路径包含 /cs/)
      if (!dataSrc.includes('/shufa/cs/')) return;

      const alt = img.attr('alt') || '';
      // alt 格式: "王铎写的草书永"
      let calligrapher = '';
      let source = '';

      // 从 alt 提取书法家名 - 格式 "XXX写的草书X"
      const altMatch = alt.match(/^(.+?)写的草书/);
      if (altMatch) {
        calligrapher = altMatch[1].trim();
      }

      // 从 li 的完整文本中提取出处信息
      const liText = el.text().trim();
      const sourceMatch = liText.match(/出自[：:](.+)/);
      if (sourceMatch) {
        source = sourceMatch[1].trim();
      } else {
        // 尝试从 li 文本中提取其他信息作为出处
        const parts = liText.split(/\s+/);
        if (parts.length > 2) {
          // 取最后几个部分作为出处描述
          const possibleSource = parts.slice(1).join(' ').replace(/^(写的|草书|书法)/g, '').trim();
          if (possibleSource.length > 2) {
            source = possibleSource;
          }
        }
      }

      // 如果没有从 alt 提取到书法家名，尝试从 li 文本提取
      if (!calligrapher) {
        // li文本格式: "王铎 拟汉张芝体知汝殊愁王铎书法"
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

/**
 * 数据源2: 词典网 (cidianwang.com)
 * 访问书法家草书索引页，从中提取包含目标汉字的条目
 * 王羲之草书: /shufa/wangxizhi2881_cs.htm
 */
async function fetchFromCidianwang(char) {
  const results = [];
  
  // 著名草书家的词典网页面ID
  const calligrapherPages = [
    { name: '王羲之', id: 'wangxizhi2881' },
    { name: '怀素', id: 'huaisu' },
    { name: '孙过庭', id: 'sunguoting' },
    { name: '张旭', id: 'zhangxu' },
    { name: '黄庭坚', id: 'huangtingjian' },
  ];

  try {
    // 并行查询多个书法家的页面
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

      // 在页面中查找包含目标汉字的链接
      $('a').each(function () {
        const el = $(this);
        const href = el.attr('href') || '';
        const text = el.text().trim();

        // 查找汉字条目链接
        if (text === char || text.startsWith(char + ' ')) {
          // 找到匹配的汉字，获取对应的图片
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

/**
 * 获取汉字的草书数据（聚合多数据源）
 * GET /api/cursive?char=永
 */
app.get('/api/cursive', async (req, res) => {
  const char = (req.query.char || '').trim();

  // 验证输入
  if (!char || char.length !== 1) {
    return res.json({
      success: false,
      error: '请输入一个汉字',
      results: []
    });
  }

  // 简单判断是否是汉字
  if (!/[\u4e00-\u9fff]/.test(char)) {
    return res.json({
      success: false,
      error: '请输入一个有效的汉字',
      results: []
    });
  }

  console.log(`[API] 查询草书: "${char}"`);

  try {
    // 并行从多个数据源获取数据
    const [zitiewangResults, cidianwangResults] = await Promise.all([
      fetchFromZitiewang(char),
      fetchFromCidianwang(char)
    ]);

    // 合并结果
    let allResults = [...zitiewangResults, ...cidianwangResults];

    // 去重（基于 imageUrl）
    const seen = new Set();
    allResults = allResults.filter(item => {
      if (seen.has(item.imageUrl)) return false;
      seen.add(item.imageUrl);
      return true;
    });

    // 按书法家知名度排序
    allResults.sort((a, b) => {
      const aIdx = FAMOUS_CALLIGRAPHERS.indexOf(a.calligrapher);
      const bIdx = FAMOUS_CALLIGRAPHERS.indexOf(b.calligrapher);
      const aFamous = aIdx !== -1 ? aIdx : 999;
      const bFamous = bIdx !== -1 ? bIdx : 999;
      return aFamous - bFamous;
    });

    console.log(`[API] "${char}" 返回 ${allResults.length} 条结果 (字帖网: ${zitiewangResults.length}, 词典网: ${cidianwangResults.length})`);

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
});

// 图片代理接口（避免前端跨域问题）
app.get('/api/proxy', async (req, res) => {
  const imageUrl = req.query.url;
  if (!imageUrl) {
    return res.status(400).send('Missing url parameter');
  }

  // 只允许代理已知的书法图片域名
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

  // 根据域名选择合适的 Referer（img.zitiewang.com 需要用主站 Referer 才不会被拒绝）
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
    res.set('Content-Type', contentType);
    res.set('Cache-Control', 'public, max-age=86400'); // 缓存1天
    res.send(resp.data);
  } catch (err) {
    console.error('[Proxy] Error:', err.message);
    res.status(502).send('Failed to fetch image');
  }
});

app.listen(PORT, () => {
  console.log(`🌿 草书查询工具已启动`);
  console.log(`   访问地址: http://localhost:${PORT}`);
  console.log(`   按 Ctrl+C 停止服务器`);
});
