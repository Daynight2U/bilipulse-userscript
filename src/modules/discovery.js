  // ============================================================================
  // 9. Shadow DOM 玻璃态控制面板 UI (完全样式隔离，零污染 B 站页面)
  // ============================================================================
  const PROJECT_URL = 'https://github.com/Daynight2U/bilipulse-userscript';
  const Discovery = {
    groups: [
      ['自然', '潮间带生物', '城市观鸟', '真菌延时摄影', '鲸落生态'],
      ['工程', '盾构机原理', '机械表拆解', '古桥营造', '芯片光刻'],
      ['人文', '敦煌壁画修复', '方言田野调查', '古地图史', '海上丝绸之路'],
      ['艺术', '定格动画幕后', '木刻版画', '电影拟音', '敦煌乐器复原'],
      ['生活', '旧家具翻新', '阳台堆肥', '面包发酵实验', '自行车维修'],
      ['科学', '引力波探测', '云室实验', '冰芯气候', '拓扑学入门'],
      ['运动', '攀岩读线', '帆船逆风航行', '飞盘战术', '定向越野'],
      ['职业', '灯塔守护人', '野生动物救助员', '调律师日常', '列车检修员']
    ],
    batch: [],
    getPrefs() {
      return Store.getDiscoveryPrefs();
    },
    addCustomTopic(category, topic) {
      const c = String(category || '自定义').trim().slice(0, 12);
      const t = String(topic || '').trim().slice(0, 24);
      if (!t) return false;
      const prefs = this.getPrefs();
      if (prefs.customTopics.some((item) => item.topic === t)) return false;
      prefs.customTopics.push({ category: c, topic: t });
      Store.saveDiscoveryPrefs(prefs);
      return true;
    },
    removeCustomTopic(topic) {
      const prefs = this.getPrefs();
      prefs.customTopics = prefs.customTopics.filter((item) => item.topic !== topic);
      Store.saveDiscoveryPrefs(prefs);
    },
    setFeedback(category, type) {
      const prefs = this.getPrefs();
      prefs.likedCategories = prefs.likedCategories.filter((c) => c !== category);
      prefs.dislikedCategories = prefs.dislikedCategories.filter((c) => c !== category);
      if (type === 'like') prefs.likedCategories.push(category);
      else if (type === 'dislike') prefs.dislikedCategories.push(category);
      Store.saveDiscoveryPrefs(prefs);
    },
    buildCategoryMap() {
      const map = new Map();
      for (const [category, ...topics] of this.groups) {
        map.set(category, [...topics]);
      }
      const prefs = this.getPrefs();
      for (const item of prefs.customTopics) {
        if (!item?.topic) continue;
        const cat = item.category || '自定义';
        if (!map.has(cat)) map.set(cat, []);
        const arr = map.get(cat);
        if (!arr.includes(item.topic)) arr.push(item.topic);
      }
      return map;
    },
    refresh() {
      const prefs = this.getPrefs();
      const map = this.buildCategoryMap();
      const previous = this.batch.map((item) => item.topic);
      const recentSet = new Set(prefs.recentTopics || []);
      const dislikedSet = new Set(prefs.dislikedCategories || []);
      const likedSet = new Set(prefs.likedCategories || []);

      const allCats = Array.from(map.keys());
      // 若过滤掉不感兴趣分类后仍至少有 4 个分类，则跳过不感兴趣分类
      const filteredCats = allCats.filter((c) => !dislikedSet.has(c));
      const baseCats = filteredCats.length >= 4 ? filteredCats : allCats;
      // 优先选择包含非上一批话题的分类，确保只有 1 个自定义话题的分类不会连续两批重复
      const nonRepeatCats = baseCats.filter((c) => (map.get(c) || []).some((t) => !previous.includes(t)));
      const candidateCats = nonRepeatCats.length >= 4 ? nonRepeatCats : baseCats;

      // 喜欢的分类加权（增加被抽中概率）
      const weightedPool = [];
      for (const c of candidateCats) {
        weightedPool.push(c);
        if (likedSet.has(c)) weightedPool.push(c);
      }

      const chosenCats = [];
      let safety = 0;
      while (chosenCats.length < 4 && safety++ < 100) {
        const pick = weightedPool[Math.floor(Math.random() * weightedPool.length)];
        if (!chosenCats.includes(pick)) chosenCats.push(pick);
      }

      this.batch = chosenCats.map((category) => {
        const topics = map.get(category) || [];
        // 严格排除上一批话题；再优先排除近期推荐过的话题
        const nonPrev = topics.filter((t) => !previous.includes(t));
        const base = nonPrev.length > 0 ? nonPrev : topics;
        const fresh = base.filter((t) => !recentSet.has(t));
        const finalChoices = fresh.length > 0 ? fresh : base;
        const topic = finalChoices[Math.floor(Math.random() * finalChoices.length)];
        return { category, topic };
      });

      const nextRecent = [...(prefs.recentTopics || []), ...this.batch.map((i) => i.topic)];
      prefs.recentTopics = nextRecent.slice(-12);
      Store.saveDiscoveryPrefs(prefs);
    },
    usage() {
      return GM_getValue('bp_local_usage', { days: 0, opens: 0, searches: 0 });
    },
    record(key) {
      const stats = this.usage();
      const day = new Date().toDateString();
      if (stats.last !== day) {
        stats.days++;
        stats.last = day;
      }
      stats[key]++;
      GM_setValue('bp_local_usage', stats);
      return stats;
    },
  };
