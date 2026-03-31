/**
 * 观墨 - 草书书法查询工具
 * 前端交互逻辑
 */

(function () {
  'use strict';

  // DOM 元素
  const searchForm = document.getElementById('searchForm');
  const charInput = document.getElementById('charInput');
  const searchBtn = document.getElementById('searchBtn');
  const loadingArea = document.getElementById('loadingArea');
  const errorArea = document.getElementById('errorArea');
  const errorText = document.getElementById('errorText');
  const resultSection = document.getElementById('resultSection');
  const resultChar = document.getElementById('resultChar');
  const resultCount = document.getElementById('resultCount');
  const resultGrid = document.getElementById('resultGrid');
  const sourceInfo = document.getElementById('sourceInfo');
  const noResult = document.getElementById('noResult');
  const lightbox = document.getElementById('lightbox');
  const lightboxOverlay = document.getElementById('lightboxOverlay');
  const lightboxClose = document.getElementById('lightboxClose');
  const lightboxImage = document.getElementById('lightboxImage');
  const lightboxCalligrapher = document.getElementById('lightboxCalligrapher');
  const lightboxSource = document.getElementById('lightboxSource');
  const lightboxProvider = document.getElementById('lightboxProvider');

  // 状态
  let currentQuery = '';
  let isLoading = false;
  let isComposing = false; // IME 合成状态（拼音/五笔输入中）

  // 初始化
  function init() {
    searchForm.addEventListener('submit', handleSubmit);
    lightboxOverlay.addEventListener('click', closeLightbox);
    lightboxClose.addEventListener('click', closeLightbox);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeLightbox();
    });

    // 监听 IME 合成状态（微信输入法、搜狗等中文输入法需要）
    charInput.addEventListener('compositionstart', function () {
      isComposing = true;
    });
    charInput.addEventListener('compositionend', function () {
      isComposing = false;
      // 合成结束后再做处理（用户已选定汉字）
      handleInputChange.call(this);
    });

    // 输入框只允许单个汉字
    charInput.addEventListener('input', function () {
      // IME 合成中不处理，等 compositionend 再处理
      if (isComposing) return;
      handleInputChange.call(this);
    });
  }

  // 统一处理输入变化
  function handleInputChange() {
    const val = this.value;
    // 移除非汉字字符，只保留第一个汉字
    const cleaned = val.replace(/[^\u4e00-\u9fff]/g, '').slice(0, 1);
    if (cleaned !== val) {
      this.value = cleaned;
    }
    // 有值且不在加载中，自动提交
    if (cleaned.length === 1 && !isLoading && cleaned !== currentQuery) {
      search(cleaned);
    }
  }

  // 处理表单提交
  function handleSubmit(e) {
    e.preventDefault();
    const char = charInput.value.trim();
    if (char) search(char);
  }

  // 执行搜索
  async function search(char) {
    if (isLoading || char === currentQuery) return;
    currentQuery = char;
    isLoading = true;

    // UI 状态切换
    showLoading();
    hideError();
    hideResult();

    try {
      const resp = await fetch(`/api/cursive?char=${encodeURIComponent(char)}`);
      const data = await resp.json();

      if (!data.success) {
        showError(data.error || '查询失败');
        return;
      }

      if (data.results.length === 0) {
        showNoResult();
        return;
      }

      showResults(data);
    } catch (err) {
      console.error('Search error:', err);
      showError('网络请求失败，请检查网络连接后重试');
    } finally {
      isLoading = false;
    }
  }

  // 渲染结果
  function showResults(data) {
    hideLoading();
    resultSection.style.display = 'block';
    resultChar.textContent = data.char;
    resultCount.textContent = `共找到 ${data.total} 种草书写法`;

    // 构建卡片
    resultGrid.innerHTML = '';
    data.results.forEach(function (item, index) {
      const card = createCard(item, index);
      resultGrid.appendChild(card);
    });

    // 来源信息
    if (data.sources) {
      const sourceTexts = data.sources
        .filter(function (s) { return s.count > 0; })
        .map(function (s) { return `${s.name} (${s.count}条)`; })
        .join('、');
      sourceInfo.textContent = sourceTexts ? '数据来源：' + sourceTexts : '';
    }

    // 添加入场动画
    const cards = resultGrid.querySelectorAll('.card');
    cards.forEach(function (card, i) {
      card.style.opacity = '0';
      card.style.transform = 'translateY(20px)';
      setTimeout(function () {
        card.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
        card.style.opacity = '1';
        card.style.transform = 'translateY(0)';
      }, i * 60);
    });

    // 滚动到结果区域
    setTimeout(function () {
      resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 200);
  }

  // 创建单个结果卡片
  function createCard(item, index) {
    const card = document.createElement('div');
    card.className = 'card';

    // 图片容器
    const imgWrapper = document.createElement('div');
    imgWrapper.className = 'card-image-wrapper';
    imgWrapper.addEventListener('click', function () {
      openLightbox(item);
    });

    const img = document.createElement('img');
    img.className = 'card-image lazy-image';
    img.dataset.src = `/api/proxy?url=${encodeURIComponent(item.imageUrl)}`;
    img.alt = item.alt || item.calligrapher + '的草书';
    img.loading = 'lazy';

    // 图片加载失败的重试机制
    let retryCount = 0;
    const maxRetries = 2;
    
    function handleImageError() {
      retryCount++;
      if (retryCount <= maxRetries) {
        // 延迟重试
        setTimeout(function () {
          img.src = img.dataset.src + '&t=' + Date.now();
        }, 500 * retryCount);
      } else {
        // 最终失败，显示占位符
        img.style.display = 'none';
        const placeholder = document.createElement('div');
        placeholder.className = 'card-placeholder';
        placeholder.textContent = item.calligrapher;
        imgWrapper.appendChild(placeholder);
      }
    }
    
    img.addEventListener('error', handleImageError);

    imgWrapper.appendChild(img);
    card.appendChild(imgWrapper);

    // 信息区域
    const info = document.createElement('div');
    info.className = 'card-info';

    const nameEl = document.createElement('h3');
    nameEl.className = 'card-calligrapher';
    nameEl.textContent = item.calligrapher || '佚名';
    info.appendChild(nameEl);

    if (item.source) {
      const sourceEl = document.createElement('p');
      sourceEl.className = 'card-source';
      sourceEl.textContent = '出处：' + item.source;
      info.appendChild(sourceEl);
    }

    card.appendChild(info);

    // 改进的懒加载：使用 IntersectionObserver，移动端更友好
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting && img.src !== img.dataset.src) {
            img.src = img.dataset.src;
            observer.unobserve(img);
          }
        });
      }, { rootMargin: '50px' });
      observer.observe(img);
    } else {
      // 降级方案：延迟加载
      setTimeout(function () {
        if (img.dataset.src && img.src !== img.dataset.src) {
          img.src = img.dataset.src;
        }
      }, 100 + index * 50);
    }

    return card;
  }

  // 放大弹窗
  function openLightbox(item) {
    lightboxImage.src = `/api/proxy?url=${encodeURIComponent(item.imageUrl)}`;
    lightboxImage.alt = item.alt || '';
    lightboxCalligrapher.textContent = item.calligrapher || '佚名';
    lightboxSource.textContent = item.source ? '出处：' + item.source : '';
    lightboxProvider.textContent = '数据来源：' + (item.provider === 'zitiewang' ? '字帖网' : '词典网');
    lightbox.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    lightbox.style.display = 'none';
    document.body.style.overflow = '';
    lightboxImage.src = '';
  }

  // UI 状态辅助函数
  function showLoading() {
    loadingArea.style.display = 'block';
  }

  function hideLoading() {
    loadingArea.style.display = 'none';
  }

  function showError(msg) {
    hideLoading();
    errorText.textContent = msg;
    errorArea.style.display = 'block';
  }

  function hideError() {
    errorArea.style.display = 'none';
  }

  function showNoResult() {
    hideLoading();
    noResult.style.display = 'block';
  }

  function hideResult() {
    resultSection.style.display = 'none';
    noResult.style.display = 'none';
  }

  // 启动
  init();
})();
