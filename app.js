(() => {
  'use strict';

  const STORAGE_KEY = 'yurutto_weight_app_v1';
  const PASSCODE_STORAGE_KEY = 'yurutto_passcode_v1';
  const DEFAULT_WEIGHT = 55.0;
  const MASKED_WEIGHT = '**.*';

  const THEME_META_COLORS = {
    green: '#6f9e86',
    blue: '#6b96b8',
    pink: '#d18798',
    beige: '#b48d6f',
    lavender: '#9684b8'
  };

  const STAMP_LABELS = {
    water: '💧 お水飲んだ',
    walk: '👟 よく歩いた',
    snack: '🍪 おやつ控えめ',
    sleep: '🌙 よく寝た',
    bike: '🚴 エアロバイク',
    workout: '💪 筋トレ',
    ems: '⚡ EMS'
  };

  const EMOJI_MOODS = ['😊', '😐', '😴', '🍰'];
  const TEXT_MOODS = ['生理', '腰痛', '頭痛', '体調不良'];
  const VALID_MOODS = [...EMOJI_MOODS, ...TEXT_MOODS];

  const WELCOME_MESSAGES = [
    'おひさしぶりです！また会えてうれしいです ☕',
    'また測れてえらい！今日からまたゆるっと 🌿',
    'おやすみ期間もおつかれさま。マイペースがいちばん ✨',
    '開いてくれただけで100点満点です 🌼',
    '久しぶりでもぜんぜん大丈夫。今の自分を知れたらOK 🕊️',
    'おかえりなさい！できる日だけ続けましょう 🍃'
  ];

  const SAVE_MESSAGES = [
    '記録しました！おつかれさまです 🌿',
    '保存しました ✨ 測れてえらい！',
    'きょうの記録を残しました ☕',
    '保存完了！ゆるっと続けましょう 🌼'
  ];

  const PASS_MESSAGES = [
    'お休みスタンプを残しました ☕ 無理しないのがいちばん！',
    '今日はパスにしました 🌙 ゆっくり休んでくださいね',
    'お休み記録OK 🍃 また気が向いた日にどうぞ'
  ];

  const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

  const state = {
    records: [],
    settings: {
      goalWeight: null,
      mode: 'lose', // 'lose' | 'keep'
      theme: 'green',
      hideWeight: false
    },
    passcode: {
      initialized: false,
      enabled: false,
      code: null
    },
    lock: {
      active: false,
      flow: 'unlock', // 'initial-create' | 'initial-confirm' | 'unlock' | 'settings-create' | 'settings-confirm'
      isChangingExisting: false,
      isChecking: false,
      input: '',
      firstEntry: ''
    },
    ui: {
      activeView: 'record',
      activeSubtab: 'list',
      selectedDate: '',
      draftWeight: DEFAULT_WEIGHT,
      draftBaseWeight: DEFAULT_WEIGHT,
      hideWeight: false,
      selectedStamps: new Set(),
      selectedMood: null,
      chartRange: '1m', // '1m' | '3m' | 'all'
      showMA: true,
      showRaw: true,
      welcomeDismissed: false,
      welcomeMessage: '',
      editingOriginalDate: null,
      editingWeight: DEFAULT_WEIGHT
    }
  };

  let toastTimer = null;

  /* ---------- 日付・数値ユーティリティ ---------- */

  function getTodayString() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseDateLocal(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }

  function formatDateStr(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function shiftDate(dateStr, deltaDays) {
    const d = parseDateLocal(dateStr);
    d.setDate(d.getDate() + deltaDays);
    return formatDateStr(d);
  }

  function diffDays(dateStrA, dateStrB) {
    const a = parseDateLocal(dateStrA);
    const b = parseDateLocal(dateStrB);
    return Math.round((a - b) / (1000 * 60 * 60 * 24));
  }

  function formatDisplayDate(dateStr) {
    const d = parseDateLocal(dateStr);
    const today = getTodayString();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const w = WEEKDAYS[d.getDay()];
    if (dateStr === today) {
      return `今日・${m}月${day}日(${w})`;
    }
    const yesterday = shiftDate(today, -1);
    if (dateStr === yesterday) {
      return `昨日・${m}月${day}日(${w})`;
    }
    return `${d.getFullYear()}年${m}月${day}日(${w})`;
  }

  function formatShortDate(dateStr) {
    const d = parseDateLocal(dateStr);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function round1(num) {
    return Math.round(num * 10) / 10;
  }

  function clampWeight(val) {
    if (!Number.isFinite(val)) return DEFAULT_WEIGHT;
    return round1(Math.min(250, Math.max(20, val)));
  }

  function formatDiff(val) {
    const r = round1(val);
    if (r === 0) return '±0.0 kg';
    return `${r > 0 ? '+' : ''}${r.toFixed(1)} kg`;
  }

  function isWeightHidden() {
    return Boolean(state.ui.hideWeight);
  }

  function formatWeightNum(val) {
    if (isWeightHidden()) return MASKED_WEIGHT;
    return val.toFixed(1);
  }

  function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  /* ---------- データ永続化 ---------- */

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.records)) {
        state.records = sanitizeRecords(parsed.records);
      }
      if (parsed.settings && typeof parsed.settings === 'object') {
        const s = parsed.settings;
        state.settings.goalWeight =
          typeof s.goalWeight === 'number' && Number.isFinite(s.goalWeight)
            ? clampWeight(s.goalWeight)
            : null;
        state.settings.mode = s.mode === 'keep' ? 'keep' : 'lose';
        state.settings.theme = THEME_META_COLORS[s.theme] ? s.theme : 'green';
        state.settings.hideWeight = Boolean(s.hideWeight);
      }
      state.ui.hideWeight = state.settings.hideWeight;
    } catch (e) {
      console.warn('データの読み込みに失敗しました:', e);
    }
  }

  function saveData() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          records: state.records,
          settings: state.settings
        })
      );
    } catch (e) {
      showToast('保存に失敗しました（ストレージ容量を確認してください）');
    }
  }

  function loadPasscode() {
    try {
      const raw = localStorage.getItem(PASSCODE_STORAGE_KEY);
      if (!raw) {
        state.passcode = { initialized: false, enabled: false, code: null };
        return;
      }
      const parsed = JSON.parse(raw);
      const validCode = typeof parsed.code === 'string' && /^\d{4}$/.test(parsed.code)
        ? parsed.code
        : null;
      state.passcode = {
        initialized: Boolean(parsed.initialized),
        enabled: Boolean(parsed.enabled && validCode),
        code: parsed.enabled && validCode ? validCode : null
      };
    } catch (e) {
      state.passcode = { initialized: false, enabled: false, code: null };
    }
  }

  function savePasscode() {
    try {
      localStorage.setItem(PASSCODE_STORAGE_KEY, JSON.stringify(state.passcode));
    } catch (e) {
      showToast('パスコードの保存に失敗しました');
    }
  }

  function sanitizeRecords(records) {
    const byDate = new Map();
    for (const item of records) {
      if (!item || typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
        continue;
      }
      const isPass = Boolean(item.isPass);
      const weightNum = !isPass && item.weight !== null && item.weight !== ''
        ? Number(item.weight)
        : null;
      const validWeight = weightNum !== null && Number.isFinite(weightNum)
        ? clampWeight(weightNum)
        : null;

      if (!isPass && validWeight === null) continue;

      const stamps = Array.isArray(item.stamps)
        ? item.stamps.filter((st) => Boolean(STAMP_LABELS[st]))
        : [];
      const mood = VALID_MOODS.includes(item.mood) ? item.mood : null;
      const memo = typeof item.memo === 'string' ? item.memo.slice(0, 200) : '';

      byDate.set(item.date, {
        date: item.date,
        weight: isPass ? null : validWeight,
        isPass,
        stamps: Array.from(new Set(stamps)),
        mood,
        memo,
        updatedAt: item.updatedAt || new Date().toISOString()
      });
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }

  function getRecordByDate(dateStr) {
    return state.records.find((r) => r.date === dateStr) || null;
  }

  function getWeightRecords() {
    return state.records.filter((r) => !r.isPass && typeof r.weight === 'number');
  }

  function getLatestWeight(beforeOrOnDate = null) {
    const list = getWeightRecords();
    if (list.length === 0) return DEFAULT_WEIGHT;
    if (beforeOrOnDate) {
      const prior = list.filter((r) => r.date <= beforeOrOnDate);
      if (prior.length > 0) return prior[prior.length - 1].weight;
    }
    return list[list.length - 1].weight;
  }

  function upsertRecord(record) {
    const idx = state.records.findIndex((r) => r.date === record.date);
    if (idx >= 0) {
      state.records[idx] = record;
    } else {
      state.records.push(record);
    }
    state.records.sort((a, b) => a.date.localeCompare(b.date));
    saveData();
  }

  function deleteRecordByDate(dateStr) {
    state.records = state.records.filter((r) => r.date !== dateStr);
    saveData();
  }

  /* ---------- UIフィードバック ---------- */

  function showToast(message) {
    const el = document.getElementById('toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  function applyTheme(themeName) {
    const valid = THEME_META_COLORS[themeName] ? themeName : 'green';
    document.documentElement.setAttribute('data-theme', valid);
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', THEME_META_COLORS[valid]);

    document.querySelectorAll('.theme-option').forEach((btn) => {
      const isActive = btn.dataset.themeChoice === valid;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
  }

  function updateHeaderMode() {
    const badge = document.getElementById('header-mode-badge');
    const sub = document.getElementById('header-subtitle');
    if (state.settings.mode === 'keep') {
      badge.hidden = false;
      sub.textContent = '今のペースをゆったりキープ中。';
    } else {
      badge.hidden = true;
      sub.textContent = '測れる日だけで、じゅうぶん。';
    }
    updateQuickHideButton();
  }

  function updateQuickHideButton() {
    const btn = document.getElementById('quick-hide-btn');
    const label = document.getElementById('quick-hide-label');
    if (!btn || !label) return;
    const hidden = isWeightHidden();
    btn.classList.toggle('active', hidden);
    btn.setAttribute('aria-pressed', String(hidden));
    label.textContent = hidden ? '伏字中' : '隠す';
  }

  function refreshAllWeightDisplays() {
    updateQuickHideButton();
    renderRecordWeightDisplay();
    if (state.ui.activeView === 'graph') {
      renderGraphView();
    } else if (state.ui.activeView === 'history') {
      renderHistoryAndSettings();
    } else {
      renderSettingsPanel();
    }
  }

  /* ---------- 1. 記録画面 ---------- */

  function renderWelcomeBanner() {
    const banner = document.getElementById('welcome-banner');
    const textEl = document.getElementById('welcome-text');

    if (state.ui.welcomeDismissed || state.records.length === 0) {
      banner.hidden = true;
      return;
    }

    const today = getTodayString();
    const lastRecord = state.records[state.records.length - 1];
    const gap = diffDays(today, lastRecord.date);

    if (gap >= 3) {
      if (!state.ui.welcomeMessage) {
        state.ui.welcomeMessage = pickRandom(WELCOME_MESSAGES);
      }
      textEl.textContent = state.ui.welcomeMessage;
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }

  function loadDateIntoRecordForm(dateStr) {
    state.ui.selectedDate = dateStr;
    const today = getTodayString();

    document.getElementById('record-date').value = dateStr;
    document.getElementById('date-display').textContent = formatDisplayDate(dateStr);
    document.getElementById('date-today-btn').hidden = dateStr === today;
    document.getElementById('date-next-btn').disabled = dateStr >= today;
    document.getElementById('date-next-btn').style.opacity = dateStr >= today ? '0.35' : '1';

    const existing = getRecordByDate(dateStr);
    const weightInput = document.getElementById('weight-input');
    const statusPill = document.getElementById('record-status-pill');
    const saveBtn = document.getElementById('save-record-btn');
    const memoDetails = document.getElementById('memo-details');
    const memoInput = document.getElementById('memo-input');

    state.ui.selectedStamps.clear();
    state.ui.selectedMood = null;

    if (existing) {
      existing.stamps.forEach((s) => state.ui.selectedStamps.add(s));
      state.ui.selectedMood = existing.mood;
      memoInput.value = existing.memo || '';

      if (existing.isPass) {
        const latest = getLatestWeight(dateStr);
        state.ui.draftWeight = latest;
        state.ui.draftBaseWeight = latest;
        statusPill.textContent = '🍵 この日は「お休み」で記録済み';
        statusPill.hidden = false;
        saveBtn.textContent = '体重で上書き保存';
      } else {
        state.ui.draftWeight = existing.weight;
        state.ui.draftBaseWeight = existing.weight;
        statusPill.textContent = '✓ この日の記録を編集中';
        statusPill.hidden = false;
        saveBtn.textContent = '記録を更新する';
      }
      memoDetails.open = Boolean(existing.memo);
    } else {
      const latest = getLatestWeight(dateStr);
      state.ui.draftWeight = latest;
      state.ui.draftBaseWeight = latest;
      statusPill.hidden = true;
      saveBtn.textContent = '記録を保存する';
      memoInput.value = '';
      memoDetails.open = false;
    }

    weightInput.value = state.ui.draftWeight.toFixed(1);
    renderRecordWeightDisplay();
    syncStampAndMoodButtons();
    updateMemoPreview();
  }

  function renderRecordWeightDisplay() {
    const weightInput = document.getElementById('weight-input');
    const weightMasked = document.getElementById('weight-masked');
    const deltaHint = document.getElementById('weight-delta-hint');
    const hidden = isWeightHidden();

    weightInput.value = state.ui.draftWeight.toFixed(1);
    weightInput.hidden = hidden;
    weightMasked.hidden = !hidden;

    if (hidden) {
      const delta = round1(state.ui.draftWeight - state.ui.draftBaseWeight);
      if (delta !== 0) {
        deltaHint.textContent = `表示値から ${formatDiff(delta)} 調整中`;
        deltaHint.hidden = false;
      } else {
        deltaHint.hidden = true;
      }
    } else {
      deltaHint.hidden = true;
    }
  }

  function syncStampAndMoodButtons() {
    document.querySelectorAll('#stamps-grid .stamp-btn').forEach((btn) => {
      const active = state.ui.selectedStamps.has(btn.dataset.stamp);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    document.querySelectorAll('#moods-grid .mood-btn').forEach((btn) => {
      const active = state.ui.selectedMood === btn.dataset.mood;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function updateMemoPreview() {
    const val = document.getElementById('memo-input').value.trim();
    document.getElementById('memo-preview').textContent = val ? val : '';
  }

  function adjustWeight(delta) {
    const input = document.getElementById('weight-input');
    let base = state.ui.draftWeight;
    if (!isWeightHidden()) {
      const current = parseFloat(input.value);
      if (Number.isFinite(current)) base = current;
    }
    state.ui.draftWeight = clampWeight(base + delta);
    renderRecordWeightDisplay();
  }

  function handleSaveWeight() {
    const input = document.getElementById('weight-input');
    let parsed = state.ui.draftWeight;
    if (!isWeightHidden()) {
      parsed = parseFloat(input.value);
    }
    if (!Number.isFinite(parsed) || parsed < 20 || parsed > 250) {
      showToast('体重は 20.0〜250.0 kg の範囲で入力してください');
      if (!isWeightHidden()) input.focus();
      return;
    }

    const weight = clampWeight(parsed);
    state.ui.draftWeight = weight;
    state.ui.draftBaseWeight = weight;
    renderRecordWeightDisplay();

    upsertRecord({
      date: state.ui.selectedDate,
      weight,
      isPass: false,
      stamps: Array.from(state.ui.selectedStamps),
      mood: state.ui.selectedMood,
      memo: document.getElementById('memo-input').value.trim(),
      updatedAt: new Date().toISOString()
    });

    state.ui.welcomeDismissed = true;
    renderWelcomeBanner();
    loadDateIntoRecordForm(state.ui.selectedDate);
    showToast(pickRandom(SAVE_MESSAGES));
  }

  function handlePassDay() {
    upsertRecord({
      date: state.ui.selectedDate,
      weight: null,
      isPass: true,
      stamps: Array.from(state.ui.selectedStamps),
      mood: state.ui.selectedMood,
      memo: document.getElementById('memo-input').value.trim(),
      updatedAt: new Date().toISOString()
    });

    state.ui.welcomeDismissed = true;
    renderWelcomeBanner();
    loadDateIntoRecordForm(state.ui.selectedDate);
    showToast(pickRandom(PASS_MESSAGES));
  }

  /* ---------- 2. グラフ画面 ---------- */

  function computeMovingAverage(points, windowSize = 5) {
    return points.map((pt, idx) => {
      const start = Math.max(0, idx - windowSize + 1);
      const slice = points.slice(start, idx + 1);
      const sum = slice.reduce((acc, item) => acc + item.weight, 0);
      return {
        date: pt.date,
        weight: round1(sum / slice.length)
      };
    });
  }

  function filterPointsByRange(allWeightRecords, range) {
    if (range === 'all' || allWeightRecords.length === 0) {
      return allWeightRecords;
    }
    const today = getTodayString();
    const days = range === '1m' ? 30 : 90;
    const cutoff = shiftDate(today, -days);
    return allWeightRecords.filter((r) => r.date >= cutoff);
  }

  function renderGraphView() {
    const allWeights = getWeightRecords();
    renderComparisonCards(allWeights);
    renderMetaphorCard(allWeights);
    renderGraphMilestoneCard(allWeights);
    renderSvgChart(allWeights);
  }

  function renderComparisonCards(allWeights) {
    const prevVal = document.getElementById('diff-prev-value');
    const prevSub = document.getElementById('diff-prev-sub');
    const monthVal = document.getElementById('diff-month-value');
    const monthSub = document.getElementById('diff-month-sub');

    prevVal.classList.remove('is-down');
    monthVal.classList.remove('is-down');

    if (allWeights.length < 2) {
      prevVal.textContent = '—';
      prevSub.textContent = '記録が2回たまると表示';
    } else {
      const latest = allWeights[allWeights.length - 1];
      const prev = allWeights[allWeights.length - 2];
      const diff = round1(latest.weight - prev.weight);
      prevVal.textContent = formatDiff(diff);
      if (diff < 0) prevVal.classList.add('is-down');
      prevSub.textContent = `${formatShortDate(prev.date)}（${formatWeightNum(prev.weight)}kg）比`;
    }

    if (allWeights.length < 2) {
      monthVal.textContent = '—';
      monthSub.textContent = 'もう少し記録がたまると表示';
      return;
    }

    const latest = allWeights[allWeights.length - 1];
    const targetDate = shiftDate(latest.date, -30);

    // 1か月前に最も近い記録を探す（最低14日以上前の記録）
    let bestCandidate = null;
    let bestGap = Infinity;
    for (let i = 0; i < allWeights.length - 1; i++) {
      const rec = allWeights[i];
      const daysAgo = diffDays(latest.date, rec.date);
      if (daysAgo < 14) continue;
      const gapFrom30 = Math.abs(diffDays(rec.date, targetDate));
      if (gapFrom30 < bestGap && gapFrom30 <= 20) {
        bestGap = gapFrom30;
        bestCandidate = rec;
      }
    }

    if (!bestCandidate) {
      monthVal.textContent = '—';
      monthSub.textContent = '1か月ほど経つと表示されます';
    } else {
      const diff = round1(latest.weight - bestCandidate.weight);
      monthVal.textContent = formatDiff(diff);
      if (diff < 0) monthVal.classList.add('is-down');
      monthSub.textContent = `${formatShortDate(bestCandidate.date)}（${formatWeightNum(bestCandidate.weight)}kg）比`;
    }
  }

  function renderMetaphorCard(allWeights) {
    const card = document.getElementById('metaphor-card');
    const icon = document.getElementById('metaphor-icon');
    const title = document.getElementById('metaphor-title');
    const sub = document.getElementById('metaphor-sub');

    if (allWeights.length < 2) {
      card.hidden = true;
      return;
    }

    const first = allWeights[0];
    const latest = allWeights[allWeights.length - 1];
    const diff = round1(latest.weight - first.weight);

    card.hidden = false;
    if (diff <= -0.1) {
      const lost = Math.abs(diff);
      const bottles = round1(lost / 0.5);
      icon.textContent = '🧴';
      title.textContent = `はじめから ${lost.toFixed(1)}kg 減！ 500mlペットボトル約 ${bottles.toFixed(1)} 本分`;
      sub.textContent = `${formatShortDate(first.date)}（${formatWeightNum(first.weight)}kg）からの変化です。じわじわ積み重なっています ✨`;
    } else if (diff === 0) {
      icon.textContent = '🌿';
      title.textContent = 'はじめの記録から ±0.0kg で安定キープ中';
      sub.textContent = `${formatShortDate(first.date)}と同じ体重を保てています。とても安定しています！`;
    } else {
      icon.textContent = '☕';
      title.textContent = `はじめの記録から +${diff.toFixed(1)}kg（ゆらぎの範囲内）`;
      sub.textContent = '水分や食事で1kg前後は自然に動くもの。長い目でゆるく見ていきましょう。';
    }
  }

  function renderGraphMilestoneCard(allWeights) {
    const card = document.getElementById('graph-milestone-card');
    const icon = document.getElementById('graph-milestone-icon');
    const title = document.getElementById('graph-milestone-title');
    const sub = document.getElementById('graph-milestone-sub');

    if (state.settings.mode === 'keep') {
      card.hidden = false;
      icon.textContent = '☕';
      title.textContent = 'キープモード（おやすみ期間）';
      sub.textContent = '今は減らすより「大きく増えない」だけで花丸の期間です。';
      return;
    }

    const goal = state.settings.goalWeight;
    if (goal === null || allWeights.length === 0) {
      card.hidden = true;
      return;
    }

    const current = allWeights[allWeights.length - 1].weight;
    const remaining = round1(current - goal);
    card.hidden = false;

    if (remaining <= 0) {
      icon.textContent = '🎉';
      title.textContent = `目標の ${formatWeightNum(goal)}kg を達成中です！`;
      sub.textContent = '設定から「キープモード」に切り替えて、ゆったり維持するのもおすすめです。';
    } else {
      const miniStep = remaining > 0.5 ? round1(current - 0.5) : goal;
      const stepDiff = round1(current - miniStep);
      icon.textContent = '🌱';
      title.textContent = `小さな通過点：まずは -${stepDiff.toFixed(1)}kg（${formatWeightNum(miniStep)}kg）`;
      sub.textContent = `目標 ${formatWeightNum(goal)}kg まであと ${remaining.toFixed(1)}kg。少しずつで大丈夫。`;
    }
  }

  function renderSvgChart(allWeights) {
    const svg = document.getElementById('weight-chart');
    const emptyEl = document.getElementById('chart-empty');
    const infoEl = document.getElementById('chart-point-info');

    // 移動平均は全期間の連続データから計算し、期間フィルタで切り出す
    const allMA = computeMovingAverage(allWeights, 5);
    const maMap = new Map(allMA.map((p) => [p.date, p.weight]));

    const points = filterPointsByRange(allWeights, state.ui.chartRange);

    if (points.length === 0) {
      svg.hidden = true;
      emptyEl.hidden = false;
      infoEl.textContent = allWeights.length > 0
        ? 'この期間には体重の記録がありません（「すべて」も試してみてください）'
        : '点をタップすると日付と体重を見られます';
      return;
    }

    svg.hidden = false;
    emptyEl.hidden = true;

    const latest = points[points.length - 1];
    infoEl.textContent = `${formatShortDate(latest.date)}：${formatWeightNum(latest.weight)}kg（ゆるい平均 ${formatWeightNum(maMap.get(latest.date))}kg）`;

    const W = 360;
    const H = 220;
    const padL = 44;
    const padR = 18;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    // 縦軸の余裕をたっぷり確保（0.2kg増えても急上昇に見えない）
    const weights = points.map((p) => p.weight);
    const maWeights = points.map((p) => maMap.get(p.date));
    const allVals = [...weights, ...maWeights];
    const dataMin = Math.min(...allVals);
    const dataMax = Math.max(...allVals);
    const mid = (dataMin + dataMax) / 2;
    const span = Math.max(dataMax - dataMin + 1.8, 4.0);

    let yMin = Math.floor((mid - span / 2) * 2) / 2;
    let yMax = Math.ceil((mid + span / 2) * 2) / 2;
    if (yMax - yMin < 4.0) {
      yMin = round1(yMin - 0.5);
      yMax = round1(yMax + 0.5);
    }

    const xForIndex = (idx) => {
      if (points.length === 1) return padL + plotW / 2;
      const firstTime = parseDateLocal(points[0].date).getTime();
      const lastTime = parseDateLocal(points[points.length - 1].date).getTime();
      const spanTime = lastTime - firstTime;
      if (spanTime <= 0) {
        return padL + (plotW * idx) / (points.length - 1);
      }
      const t = parseDateLocal(points[idx].date).getTime();
      return padL + ((t - firstTime) / spanTime) * plotW;
    };

    const yForVal = (val) => {
      const ratio = (val - yMin) / (yMax - yMin);
      return padT + plotH - ratio * plotH;
    };

    const svgNS = 'http://www.w3.org/2000/svg';
    svg.innerHTML = '';

    const createEl = (tag, attrs = {}) => {
      const el = document.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
      return el;
    };

    // 横グリッド線（4分割）
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const val = yMin + ((yMax - yMin) * i) / steps;
      const y = yForVal(val);
      svg.appendChild(createEl('line', {
        x1: padL,
        y1: y,
        x2: W - padR,
        y2: y,
        stroke: '#ece7df',
        'stroke-width': 1
      }));
      const label = createEl('text', {
        x: padL - 8,
        y: y + 4,
        'text-anchor': 'end',
        fill: '#9a938a',
        'font-size': 10.5
      });
      label.textContent = formatWeightNum(val);
      svg.appendChild(label);
    }

    // 目標体重ライン（表示範囲内のときのみ控えめに表示）
    const goal = state.settings.goalWeight;
    if (goal !== null && state.settings.mode === 'lose' && goal >= yMin && goal <= yMax) {
      const gy = yForVal(goal);
      svg.appendChild(createEl('line', {
        x1: padL,
        y1: gy,
        x2: W - padR,
        y2: gy,
        stroke: 'var(--accent)',
        'stroke-width': 1.2,
        'stroke-dasharray': '4 4',
        opacity: 0.7
      }));
      const gLabel = createEl('text', {
        x: W - padR,
        y: gy - 5,
        'text-anchor': 'end',
        fill: 'var(--accent-dark)',
        'font-size': 10,
        'font-weight': 600
      });
      gLabel.textContent = `目標 ${formatWeightNum(goal)}kg`;
      svg.appendChild(gLabel);
    }

    const rawCoords = points.map((p, i) => ({
      x: xForIndex(i),
      y: yForVal(p.weight),
      point: p,
      ma: maMap.get(p.date)
    }));

    const maCoords = points.map((p, i) => ({
      x: xForIndex(i),
      y: yForVal(maMap.get(p.date))
    }));

    // 日々の記録ライン（未入力日があっても途切れずそのまま繋ぐ）
    if (state.ui.showRaw && rawCoords.length >= 2) {
      const d = rawCoords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
      svg.appendChild(createEl('path', {
        d,
        fill: 'none',
        stroke: state.ui.showMA ? 'var(--raw-line)' : 'var(--accent-line)',
        'stroke-width': state.ui.showMA ? 2 : 2.6,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }));
    }

    // ゆるい線（移動平均）
    if (state.ui.showMA && maCoords.length >= 2) {
      const d = buildSmoothPath(maCoords, padT, padT + plotH);
      svg.appendChild(createEl('path', {
        d,
        fill: 'none',
        stroke: 'var(--accent-line)',
        'stroke-width': 3,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }));
    }

    // データポイント（タップしやすい透明ヒット領域つき）
    const activeCoords = state.ui.showRaw ? rawCoords : rawCoords.map((c, i) => ({
      ...c,
      y: maCoords[i].y
    }));

    activeCoords.forEach((c) => {
      const dot = createEl('circle', {
        cx: c.x.toFixed(1),
        cy: c.y.toFixed(1),
        r: points.length > 35 ? 2.8 : 4,
        fill: '#ffffff',
        stroke: state.ui.showRaw && state.ui.showMA ? 'var(--raw-line)' : 'var(--accent-line)',
        'stroke-width': 2
      });
      svg.appendChild(dot);

      const hit = createEl('circle', {
        cx: c.x.toFixed(1),
        cy: c.y.toFixed(1),
        r: 13,
        fill: 'transparent',
        style: 'cursor: pointer;'
      });
      hit.addEventListener('click', () => {
        const moodStr = c.point.mood
          ? (TEXT_MOODS.includes(c.point.mood) ? `・${c.point.mood}` : ` ${c.point.mood}`)
          : '';
        infoEl.textContent = `${formatShortDate(c.point.date)}：${formatWeightNum(c.point.weight)}kg（ゆるい平均 ${formatWeightNum(c.ma)}kg）${moodStr}`;
      });
      svg.appendChild(hit);
    });

    // 横軸ラベル（最初・真ん中・最後）
    const labelIndices = points.length === 1
      ? [0]
      : points.length === 2
        ? [0, 1]
        : [0, Math.floor((points.length - 1) / 2), points.length - 1];

    const usedX = [];
    labelIndices.forEach((idx, pos) => {
      const x = xForIndex(idx);
      if (usedX.some((ux) => Math.abs(ux - x) < 42)) return;
      usedX.push(x);
      const anchor = pos === 0 ? 'start' : pos === labelIndices.length - 1 ? 'end' : 'middle';
      const label = createEl('text', {
        x: x.toFixed(1),
        y: H - 8,
        'text-anchor': anchor,
        fill: '#9a938a',
        'font-size': 10.5
      });
      label.textContent = formatShortDate(points[idx].date);
      svg.appendChild(label);
    });
  }

  function buildSmoothPath(coords, minY, maxY) {
    if (coords.length < 2) return '';
    const clampY = (y) => Math.min(maxY, Math.max(minY, y));
    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[i === 0 ? i : i - 1];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[i + 2 < coords.length ? i + 2 : i + 1];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);

      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  /* ---------- 3. 履歴・設定画面 ---------- */

  function renderHistoryAndSettings() {
    renderHistoryList();
    renderSettingsPanel();
  }

  function renderHistoryList() {
    const listEl = document.getElementById('history-list');
    const emptyEl = document.getElementById('history-empty');
    const countEl = document.getElementById('history-count');

    countEl.textContent = String(state.records.length);
    listEl.innerHTML = '';

    if (state.records.length === 0) {
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;

    const sortedDesc = [...state.records].reverse();

    for (const rec of sortedDesc) {
      const item = document.createElement('article');
      item.className = 'history-item';

      const top = document.createElement('div');
      top.className = 'history-top';

      const dateWrap = document.createElement('div');
      dateWrap.className = 'history-date-wrap';

      const dateSpan = document.createElement('span');
      dateSpan.className = 'history-date';
      dateSpan.textContent = formatDisplayDate(rec.date);
      dateWrap.appendChild(dateSpan);

      if (rec.mood) {
        const moodSpan = document.createElement('span');
        moodSpan.className = TEXT_MOODS.includes(rec.mood) ? 'history-mood-text' : 'history-mood';
        moodSpan.textContent = rec.mood;
        dateWrap.appendChild(moodSpan);
      }

      top.appendChild(dateWrap);

      if (rec.isPass) {
        const badge = document.createElement('span');
        badge.className = 'history-pass-badge';
        badge.textContent = '🍵 お休み';
        top.appendChild(badge);
      } else {
        const weightSpan = document.createElement('span');
        weightSpan.className = 'history-weight';
        weightSpan.textContent = `${formatWeightNum(rec.weight)} kg`;
        top.appendChild(weightSpan);
      }

      item.appendChild(top);

      if (rec.stamps && rec.stamps.length > 0) {
        const stampsWrap = document.createElement('div');
        stampsWrap.className = 'history-stamps';
        rec.stamps.forEach((st) => {
          if (!STAMP_LABELS[st]) return;
          const pill = document.createElement('span');
          pill.className = 'history-stamp-pill';
          pill.textContent = STAMP_LABELS[st];
          stampsWrap.appendChild(pill);
        });
        item.appendChild(stampsWrap);
      }

      if (rec.memo) {
        const memoP = document.createElement('p');
        memoP.className = 'history-memo';
        memoP.textContent = rec.memo;
        item.appendChild(memoP);
      }

      const actions = document.createElement('div');
      actions.className = 'history-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'mini-action-btn';
      editBtn.textContent = '編集';
      editBtn.addEventListener('click', () => openEditModal(rec));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-action-btn';
      delBtn.textContent = '削除';
      delBtn.addEventListener('click', () => {
        if (window.confirm(`${formatDisplayDate(rec.date)}の記録を削除しますか？`)) {
          deleteRecordByDate(rec.date);
          renderHistoryAndSettings();
          if (state.ui.selectedDate === rec.date) {
            loadDateIntoRecordForm(state.ui.selectedDate);
          }
          showToast('記録を削除しました');
        }
      });

      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
      item.appendChild(actions);

      listEl.appendChild(item);
    }
  }

  function renderSettingsPanel() {
    // モード切り替え
    document.querySelectorAll('#mode-switch .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === state.settings.mode);
    });
    document.getElementById('mode-hint').textContent = state.settings.mode === 'keep'
      ? 'おやすみ・キープ期間モードです。減らすことより心地よく保つことを応援します。'
      : '自分のペースで少しずつ目標に近づくモードです。';

    // 目標体重
    const goalInput = document.getElementById('goal-weight-input');
    const goalMasked = document.getElementById('goal-weight-masked');
    const saveGoalBtn = document.getElementById('save-goal-btn');
    goalInput.value = state.settings.goalWeight !== null ? state.settings.goalWeight.toFixed(1) : '';
    const maskGoal = isWeightHidden() && state.settings.goalWeight !== null;
    goalInput.hidden = maskGoal;
    goalMasked.hidden = !maskGoal;
    saveGoalBtn.disabled = maskGoal;
    saveGoalBtn.style.opacity = maskGoal ? '0.45' : '1';

    const box = document.getElementById('settings-milestone-box');
    const allWeights = getWeightRecords();

    if (state.settings.goalWeight !== null && allWeights.length > 0) {
      const current = allWeights[allWeights.length - 1].weight;
      const goal = state.settings.goalWeight;
      const diff = round1(current - goal);
      box.hidden = false;

      if (state.settings.mode === 'keep') {
        box.textContent = `今の体重は ${formatWeightNum(current)}kg（目標 ${formatWeightNum(goal)}kg）。キープモード中は前後1kgくらいのゆらぎを気にせず過ごしましょう ☕`;
      } else if (diff <= 0) {
        box.textContent = `今の体重 ${formatWeightNum(current)}kg で目標クリア中！すばらしいです 🎉`;
      } else {
        const nextStep = diff > 0.5 ? round1(current - 0.5) : goal;
        const stepAmount = round1(current - nextStep);
        box.textContent = `今の体重 ${formatWeightNum(current)}kg → まずは「-${stepAmount.toFixed(1)}kg（${formatWeightNum(nextStep)}kg）」を小さな通過点にしてみましょう 🌱（目標まであと ${diff.toFixed(1)}kg）`;
      }
    } else if (state.settings.goalWeight !== null) {
      box.hidden = false;
      box.textContent = `目標体重を ${formatWeightNum(state.settings.goalWeight)}kg に設定しています。体重を記録すると小さな通過点が表示されます。`;
    } else {
      box.hidden = true;
    }

    // 体重を伏字で隠す設定
    const hideToggle = document.getElementById('hide-weight-toggle');
    const tempNote = document.getElementById('hide-weight-temp-note');
    hideToggle.checked = state.settings.hideWeight;
    tempNote.hidden = state.ui.hideWeight === state.settings.hideWeight;

    applyTheme(state.settings.theme);
    renderPasscodeSettings();
  }

  function renderPasscodeSettings() {
    const statusText = document.getElementById('passcode-status-text');
    const actionsOn = document.getElementById('passcode-actions-on');
    const actionsOff = document.getElementById('passcode-actions-off');

    if (state.passcode.enabled) {
      statusText.textContent = '現在：ロック ON（アプリ起動時に4桁のパスコードが必要です）';
      actionsOn.hidden = false;
      actionsOff.hidden = true;
    } else {
      statusText.textContent = '現在：ロック OFF（パスコードなしで開けます）';
      actionsOn.hidden = true;
      actionsOff.hidden = false;
    }
  }

  /* ---------- パスコードロック画面 ---------- */

  function openLockScreen(flow, options = {}) {
    state.lock.active = true;
    state.lock.flow = flow;
    state.lock.isChangingExisting = Boolean(options.isChangingExisting);
    state.lock.isChecking = false;
    state.lock.input = '';
    state.lock.firstEntry = '';

    // 起動ロック・初回設定中は記録やグラフが一切見えないよう本体を隠す
    if (flow === 'unlock' || flow === 'initial-create' || flow === 'initial-confirm') {
      document.getElementById('app-shell').hidden = true;
    }

    document.getElementById('lock-message').textContent = '';
    document.getElementById('lock-screen').hidden = false;
    updateLockScreenUI();
  }

  function closeLockScreenAndRevealApp() {
    state.lock.active = false;
    state.lock.isChecking = false;
    state.lock.input = '';
    state.lock.firstEntry = '';
    document.getElementById('lock-screen').hidden = true;
    document.getElementById('app-shell').hidden = false;
  }

  function updateLockScreenUI() {
    const titleEl = document.getElementById('lock-title');
    const subEl = document.getElementById('lock-subtitle');
    const skipBtn = document.getElementById('lock-skip-btn');
    const cancelBtn = document.getElementById('lock-cancel-btn');
    const resetBtn = document.getElementById('lock-reset-btn');
    const leftBtn = document.getElementById('keypad-left-btn');
    const spacer = document.getElementById('keypad-spacer');

    skipBtn.hidden = true;
    cancelBtn.hidden = true;
    resetBtn.hidden = true;
    leftBtn.hidden = true;
    spacer.hidden = false;

    const flow = state.lock.flow;
    if (flow === 'initial-create') {
      titleEl.textContent = '4桁のパスコードを設定';
      subEl.textContent = '次回から開くときに入力します';
      skipBtn.hidden = false;
    } else if (flow === 'initial-confirm') {
      titleEl.textContent = '確認のためもう一度入力';
      subEl.textContent = '同じ4桁の数字を入力してください';
      leftBtn.textContent = 'やり直す';
      leftBtn.hidden = false;
      spacer.hidden = true;
    } else if (flow === 'unlock') {
      titleEl.textContent = 'パスコードを入力';
      subEl.textContent = 'ゆるっと体重メモ';
      resetBtn.hidden = false;
    } else if (flow === 'settings-create') {
      titleEl.textContent = state.lock.isChangingExisting
        ? '新しいパスコードを設定'
        : '4桁のパスコードを設定';
      subEl.textContent = '4桁の数字を入力してください';
      cancelBtn.hidden = false;
    } else if (flow === 'settings-confirm') {
      titleEl.textContent = '確認のためもう一度入力';
      subEl.textContent = '同じ4桁の数字を入力してください';
      leftBtn.textContent = 'やり直す';
      leftBtn.hidden = false;
      spacer.hidden = true;
      cancelBtn.hidden = false;
    }

    renderPasscodeDots();
  }

  function renderPasscodeDots() {
    const dots = document.querySelectorAll('#passcode-dots .passcode-dot');
    dots.forEach((dot, idx) => {
      dot.classList.toggle('filled', idx < state.lock.input.length);
    });
  }

  function triggerLockError(message) {
    const dotsWrap = document.getElementById('passcode-dots');
    const msgEl = document.getElementById('lock-message');
    state.lock.isChecking = true;
    msgEl.textContent = message;
    dotsWrap.classList.remove('shake');
    void dotsWrap.offsetWidth;
    dotsWrap.classList.add('shake');
    state.lock.input = '';
    setTimeout(() => {
      state.lock.isChecking = false;
      renderPasscodeDots();
    }, 240);
  }

  function handlePasscodeDigit(digit) {
    if (!state.lock.active || state.lock.isChecking) return;
    if (state.lock.input.length >= 4) return;

    state.lock.input += digit;
    document.getElementById('lock-message').textContent = '';
    renderPasscodeDots();

    if (state.lock.input.length === 4) {
      const entered = state.lock.input;
      state.lock.isChecking = true;
      setTimeout(() => {
        state.lock.isChecking = false;
        processCompletedPasscode(entered);
      }, 120);
    }
  }

  function handlePasscodeBackspace() {
    if (!state.lock.active || state.lock.isChecking || state.lock.input.length === 0) return;
    state.lock.input = state.lock.input.slice(0, -1);
    renderPasscodeDots();
  }

  function processCompletedPasscode(entered) {
    const flow = state.lock.flow;

    if (flow === 'unlock') {
      if (entered === state.passcode.code) {
        closeLockScreenAndRevealApp();
      } else {
        triggerLockError('パスコードがちがいます。もう一度入力してください');
      }
      return;
    }

    if (flow === 'initial-create') {
      state.lock.firstEntry = entered;
      state.lock.input = '';
      state.lock.flow = 'initial-confirm';
      updateLockScreenUI();
      return;
    }

    if (flow === 'initial-confirm') {
      if (entered === state.lock.firstEntry) {
        state.passcode = { initialized: true, enabled: true, code: entered };
        savePasscode();
        closeLockScreenAndRevealApp();
        renderPasscodeSettings();
        showToast('パスコードを設定しました 🔒');
      } else {
        state.lock.firstEntry = '';
        state.lock.flow = 'initial-create';
        updateLockScreenUI();
        triggerLockError('パスコードが一致しませんでした。もう一度設定してください');
      }
      return;
    }

    if (flow === 'settings-create') {
      state.lock.firstEntry = entered;
      state.lock.input = '';
      state.lock.flow = 'settings-confirm';
      updateLockScreenUI();
      return;
    }

    if (flow === 'settings-confirm') {
      if (entered === state.lock.firstEntry) {
        const wasChanging = state.lock.isChangingExisting;
        state.passcode = { initialized: true, enabled: true, code: entered };
        savePasscode();
        closeLockScreenAndRevealApp();
        renderPasscodeSettings();
        showToast(wasChanging ? 'パスコードを変更しました 🔐' : 'パスコードロックをオンにしました 🔒');
      } else {
        state.lock.firstEntry = '';
        state.lock.flow = 'settings-create';
        updateLockScreenUI();
        triggerLockError('パスコードが一致しませんでした。もう一度入力してください');
      }
    }
  }

  function resetAllAppData() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(PASSCODE_STORAGE_KEY);
    } catch (e) {
      console.warn('リセット時の削除エラー:', e);
    }

    state.records = [];
    state.settings = { goalWeight: null, mode: 'lose', theme: 'green', hideWeight: false };
    state.ui.hideWeight = false;
    state.passcode = { initialized: false, enabled: false, code: null };
    state.ui.welcomeDismissed = false;
    state.ui.welcomeMessage = '';

    applyTheme('green');
    updateHeaderMode();
    loadDateIntoRecordForm(getTodayString());
    renderWelcomeBanner();
    renderHistoryAndSettings();
    switchView('record');

    document.getElementById('reset-confirm-modal').hidden = true;
    openLockScreen('initial-create');
    showToast('すべてのデータをリセットしました');
  }

  /* ---------- 編集モーダル ---------- */

  function openEditModal(rec) {
    state.ui.editingOriginalDate = rec.date;
    state.ui.editingWeight = rec.isPass ? getLatestWeight(rec.date) : rec.weight;
    document.getElementById('edit-date').value = rec.date;
    document.getElementById('edit-is-pass').checked = Boolean(rec.isPass);
    document.getElementById('edit-weight').value = state.ui.editingWeight.toFixed(1);
    document.getElementById('edit-weight-group').hidden = Boolean(rec.isPass);

    const hidden = isWeightHidden();
    document.getElementById('edit-weight').hidden = hidden;
    document.getElementById('edit-weight-masked-wrap').hidden = !hidden;

    document.getElementById('edit-memo').value = rec.memo || '';

    document.querySelectorAll('#edit-stamps .chip-toggle').forEach((btn) => {
      btn.classList.toggle('active', rec.stamps.includes(btn.dataset.stamp));
    });
    document.querySelectorAll('#edit-moods .chip-toggle').forEach((btn) => {
      btn.classList.toggle('active', rec.mood === btn.dataset.mood);
    });

    document.getElementById('edit-modal').hidden = false;
  }

  function closeEditModal() {
    document.getElementById('edit-modal').hidden = true;
    state.ui.editingOriginalDate = null;
  }

  function saveEditModal() {
    const newDate = document.getElementById('edit-date').value;
    if (!newDate) {
      showToast('日付を選択してください');
      return;
    }

    const isPass = document.getElementById('edit-is-pass').checked;
    let weight = null;
    if (!isPass) {
      if (isWeightHidden()) {
        weight = clampWeight(state.ui.editingWeight);
      } else {
        const parsed = parseFloat(document.getElementById('edit-weight').value);
        if (!Number.isFinite(parsed) || parsed < 20 || parsed > 250) {
          showToast('体重は 20.0〜250.0 kg の範囲で入力してください');
          return;
        }
        weight = clampWeight(parsed);
      }
    }

    const stamps = Array.from(document.querySelectorAll('#edit-stamps .chip-toggle.active'))
      .map((b) => b.dataset.stamp);
    const activeMoodBtn = document.querySelector('#edit-moods .chip-toggle.active');
    const mood = activeMoodBtn ? activeMoodBtn.dataset.mood : null;
    const memo = document.getElementById('edit-memo').value.trim();

    if (state.ui.editingOriginalDate && state.ui.editingOriginalDate !== newDate) {
      deleteRecordByDate(state.ui.editingOriginalDate);
    }

    upsertRecord({
      date: newDate,
      weight,
      isPass,
      stamps,
      mood,
      memo,
      updatedAt: new Date().toISOString()
    });

    closeEditModal();
    renderHistoryAndSettings();
    loadDateIntoRecordForm(state.ui.selectedDate);
    showToast('記録を更新しました ✨');
  }

  /* ---------- バックアップ（JSON / CSV） ---------- */

  function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportJson() {
    const payload = {
      app: 'ゆるっと体重メモ',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      records: state.records
    };
    downloadFile(
      JSON.stringify(payload, null, 2),
      `yurutto-weight-backup-${getTodayString()}.json`,
      'application/json'
    );
    showToast('JSONバックアップを保存しました');
  }

  function importJsonFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.records)) {
          showToast('バックアップファイルの形式が正しくありません');
          return;
        }
        const cleaned = sanitizeRecords(parsed.records);
        const ok = window.confirm(
          `${cleaned.length}件の記録を読み込みます。同じ日付の記録は上書きされます。続けますか？`
        );
        if (!ok) return;

        // 既存データとマージ（インポート側を優先）
        const mergedMap = new Map(state.records.map((r) => [r.date, r]));
        cleaned.forEach((r) => mergedMap.set(r.date, r));
        state.records = Array.from(mergedMap.values()).sort((a, b) => a.date.localeCompare(b.date));

        if (parsed.settings && typeof parsed.settings === 'object') {
          const s = parsed.settings;
          if (typeof s.goalWeight === 'number' && Number.isFinite(s.goalWeight)) {
            state.settings.goalWeight = clampWeight(s.goalWeight);
          } else if (s.goalWeight === null) {
            state.settings.goalWeight = null;
          }
          if (s.mode === 'lose' || s.mode === 'keep') state.settings.mode = s.mode;
          if (THEME_META_COLORS[s.theme]) state.settings.theme = s.theme;
          if (typeof s.hideWeight === 'boolean') {
            state.settings.hideWeight = s.hideWeight;
            state.ui.hideWeight = s.hideWeight;
          }
        }

        saveData();
        applyTheme(state.settings.theme);
        updateHeaderMode();
        loadDateIntoRecordForm(state.ui.selectedDate);
        renderWelcomeBanner();
        renderHistoryAndSettings();
        showToast(`${cleaned.length}件のデータを復元しました ✨`);
      } catch (e) {
        showToast('JSONの読み込みに失敗しました');
      }
    };
    reader.readAsText(file);
  }

  function escapeCsvCell(val) {
    const str = String(val ?? '');
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportCsv() {
    const header = ['日付', '体重(kg)', 'お休み', 'きぶん', 'できたことスタンプ', 'メモ'];
    const rows = state.records.map((r) => [
      r.date,
      r.isPass || r.weight === null ? '' : r.weight.toFixed(1),
      r.isPass ? 'お休み' : '',
      r.mood || '',
      (r.stamps || []).map((st) => STAMP_LABELS[st] || st).join(' / '),
      r.memo || ''
    ]);
    const csvLines = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    downloadFile(
      '\uFEFF' + csvLines,
      `yurutto-weight-${getTodayString()}.csv`,
      'text/csv;charset=utf-8'
    );
    showToast('CSVファイルを書き出しました');
  }

  /* ---------- タブ切り替え ---------- */

  function switchView(viewName) {
    state.ui.activeView = viewName;
    document.querySelectorAll('.view').forEach((v) => {
      v.classList.toggle('active', v.id === `view-${viewName}`);
    });
    document.querySelectorAll('.bottom-nav .nav-btn').forEach((btn) => {
      const isCurrent = btn.dataset.view === viewName;
      btn.classList.toggle('active', isCurrent);
      if (isCurrent) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    if (viewName === 'graph') {
      renderGraphView();
    } else if (viewName === 'history') {
      renderHistoryAndSettings();
    } else if (viewName === 'record') {
      renderWelcomeBanner();
    }
  }

  function switchSubtab(subtabName) {
    state.ui.activeSubtab = subtabName;
    document.querySelectorAll('#history-subtab .seg-btn').forEach((btn) => {
      const active = btn.dataset.subtab === subtabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.getElementById('subpanel-list').classList.toggle('active', subtabName === 'list');
    document.getElementById('subpanel-settings').classList.toggle('active', subtabName === 'settings');
  }

  /* ---------- イベント設定 ---------- */

  function bindEvents() {
    // 下部ナビ
    document.querySelectorAll('.bottom-nav .nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // おかえりバナーを閉じる
    document.getElementById('welcome-close').addEventListener('click', () => {
      state.ui.welcomeDismissed = true;
      renderWelcomeBanner();
    });

    // 日付変更
    document.getElementById('date-prev-btn').addEventListener('click', () => {
      loadDateIntoRecordForm(shiftDate(state.ui.selectedDate, -1));
    });
    document.getElementById('date-next-btn').addEventListener('click', () => {
      const today = getTodayString();
      if (state.ui.selectedDate < today) {
        loadDateIntoRecordForm(shiftDate(state.ui.selectedDate, 1));
      }
    });
    document.getElementById('date-today-btn').addEventListener('click', () => {
      loadDateIntoRecordForm(getTodayString());
    });
    document.getElementById('record-date').addEventListener('change', (e) => {
      if (e.target.value) {
        const today = getTodayString();
        const picked = e.target.value > today ? today : e.target.value;
        loadDateIntoRecordForm(picked);
      }
    });

    // ヘッダーの一時的な目隠し切り替えボタン（👁）
    document.getElementById('quick-hide-btn').addEventListener('click', () => {
      state.ui.hideWeight = !state.ui.hideWeight;
      refreshAllWeightDisplays();
      showToast(state.ui.hideWeight ? '体重を一時的に伏字にしました' : '体重を一時的に表示しました');
    });

    // 伏字中の体重欄をタップしたときの案内
    document.getElementById('weight-masked').addEventListener('click', () => {
      showToast('直接入力するときは画面上の👁ボタンで表示してください');
    });

    // 直接数値入力を draftWeight に同期
    document.getElementById('weight-input').addEventListener('input', (e) => {
      const parsed = parseFloat(e.target.value);
      if (Number.isFinite(parsed)) {
        state.ui.draftWeight = parsed;
      }
    });

    // 体重を伏字で隠す設定トグル（localStorage に永続保存）
    document.getElementById('hide-weight-toggle').addEventListener('change', (e) => {
      state.settings.hideWeight = e.target.checked;
      state.ui.hideWeight = e.target.checked;
      saveData();
      refreshAllWeightDisplays();
      showToast(
        state.settings.hideWeight
          ? '体重を伏字で隠す設定をオンにしました'
          : '体重を伏字で隠す設定をオフにしました'
      );
    });

    // 体重ステップボタン
    document.querySelectorAll('.step-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        adjustWeight(parseFloat(btn.dataset.step));
      });
    });

    // 保存・お休み
    document.getElementById('save-record-btn').addEventListener('click', handleSaveWeight);
    document.getElementById('pass-day-btn').addEventListener('click', handlePassDay);

    // スタンプ（複数トグル・保存済みの日は即座に反映）
    document.querySelectorAll('#stamps-grid .stamp-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.stamp;
        if (state.ui.selectedStamps.has(key)) {
          state.ui.selectedStamps.delete(key);
        } else {
          state.ui.selectedStamps.add(key);
        }
        syncStampAndMoodButtons();
        const existing = getRecordByDate(state.ui.selectedDate);
        if (existing) {
          existing.stamps = Array.from(state.ui.selectedStamps);
          existing.updatedAt = new Date().toISOString();
          saveData();
          showToast('スタンプを反映しました ✓');
        }
      });
    });

    // きぶん（単一選択・再タップで解除・保存済みの日は即座に反映）
    document.querySelectorAll('#moods-grid .mood-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mood = btn.dataset.mood;
        state.ui.selectedMood = state.ui.selectedMood === mood ? null : mood;
        syncStampAndMoodButtons();
        const existing = getRecordByDate(state.ui.selectedDate);
        if (existing) {
          existing.mood = state.ui.selectedMood;
          existing.updatedAt = new Date().toISOString();
          saveData();
          showToast('きぶんを反映しました ✓');
        }
      });
    });

    // メモプレビュー更新
    document.getElementById('memo-input').addEventListener('input', updateMemoPreview);

    // グラフ期間切り替え
    document.querySelectorAll('#range-control .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.chartRange = btn.dataset.range;
        document.querySelectorAll('#range-control .seg-btn').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        renderSvgChart(getWeightRecords());
      });
    });

    // グラフ線の切り替え（最低どちらか1本は残す）
    const toggleMaBtn = document.getElementById('toggle-ma-btn');
    const toggleRawBtn = document.getElementById('toggle-raw-btn');

    toggleMaBtn.addEventListener('click', () => {
      if (state.ui.showMA && !state.ui.showRaw) {
        state.ui.showRaw = true;
        toggleRawBtn.classList.add('active');
        toggleRawBtn.setAttribute('aria-pressed', 'true');
      }
      state.ui.showMA = !state.ui.showMA;
      toggleMaBtn.classList.toggle('active', state.ui.showMA);
      toggleMaBtn.setAttribute('aria-pressed', String(state.ui.showMA));
      renderSvgChart(getWeightRecords());
    });

    toggleRawBtn.addEventListener('click', () => {
      if (state.ui.showRaw && !state.ui.showMA) {
        state.ui.showMA = true;
        toggleMaBtn.classList.add('active');
        toggleMaBtn.setAttribute('aria-pressed', 'true');
      }
      state.ui.showRaw = !state.ui.showRaw;
      toggleRawBtn.classList.toggle('active', state.ui.showRaw);
      toggleRawBtn.setAttribute('aria-pressed', String(state.ui.showRaw));
      renderSvgChart(getWeightRecords());
    });

    // 履歴・設定サブタブ
    document.querySelectorAll('#history-subtab .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchSubtab(btn.dataset.subtab));
    });

    // モード切り替え
    document.querySelectorAll('#mode-switch .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.mode = btn.dataset.mode;
        saveData();
        updateHeaderMode();
        renderSettingsPanel();
        showToast(state.settings.mode === 'keep' ? 'キープモードに切り替えました ☕' : '減量モードに切り替えました 🌱');
      });
    });

    // 目標体重
    document.getElementById('save-goal-btn').addEventListener('click', () => {
      if (isWeightHidden() && state.settings.goalWeight !== null) {
        showToast('目標体重を変更するときは画面上の👁ボタンで表示してください');
        return;
      }
      const val = parseFloat(document.getElementById('goal-weight-input').value);
      if (!Number.isFinite(val) || val < 20 || val > 250) {
        showToast('目標体重は 20.0〜250.0 kg の範囲で入力してください');
        return;
      }
      state.settings.goalWeight = clampWeight(val);
      saveData();
      renderSettingsPanel();
      showToast(`目標体重を ${formatWeightNum(state.settings.goalWeight)}kg に設定しました`);
    });

    document.getElementById('clear-goal-btn').addEventListener('click', () => {
      state.settings.goalWeight = null;
      saveData();
      renderSettingsPanel();
      showToast('目標体重をクリアしました');
    });

    // テーマカラー
    document.querySelectorAll('.theme-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.theme = btn.dataset.themeChoice;
        saveData();
        applyTheme(state.settings.theme);
      });
    });

    // パスコードロック設定
    document.getElementById('enable-passcode-btn').addEventListener('click', () => {
      openLockScreen('settings-create', { isChangingExisting: false });
    });
    document.getElementById('change-passcode-btn').addEventListener('click', () => {
      openLockScreen('settings-create', { isChangingExisting: true });
    });
    document.getElementById('disable-passcode-btn').addEventListener('click', () => {
      if (window.confirm('パスコードロックを解除（オフ）にしますか？')) {
        state.passcode = { initialized: true, enabled: false, code: null };
        savePasscode();
        renderPasscodeSettings();
        showToast('パスコードロックをオフにしました');
      }
    });

    // ロック画面キーパッド・操作
    document.querySelectorAll('#lock-keypad .keypad-btn[data-digit]').forEach((btn) => {
      btn.addEventListener('click', () => handlePasscodeDigit(btn.dataset.digit));
    });
    document.getElementById('keypad-backspace-btn').addEventListener('click', handlePasscodeBackspace);
    document.getElementById('keypad-left-btn').addEventListener('click', () => {
      if (state.lock.flow === 'initial-confirm') {
        state.lock.flow = 'initial-create';
        state.lock.input = '';
        state.lock.firstEntry = '';
        document.getElementById('lock-message').textContent = '';
        updateLockScreenUI();
      } else if (state.lock.flow === 'settings-confirm') {
        state.lock.flow = 'settings-create';
        state.lock.input = '';
        state.lock.firstEntry = '';
        document.getElementById('lock-message').textContent = '';
        updateLockScreenUI();
      }
    });
    document.getElementById('lock-skip-btn').addEventListener('click', () => {
      state.passcode = { initialized: true, enabled: false, code: null };
      savePasscode();
      closeLockScreenAndRevealApp();
      renderPasscodeSettings();
      showToast('あとから「履歴・設定」でいつでも設定できます');
    });
    document.getElementById('lock-cancel-btn').addEventListener('click', () => {
      closeLockScreenAndRevealApp();
    });

    // パスコード忘れ時の全データリセット確認モーダル
    document.getElementById('lock-reset-btn').addEventListener('click', () => {
      document.getElementById('reset-confirm-modal').hidden = false;
    });
    document.getElementById('reset-cancel-btn').addEventListener('click', () => {
      document.getElementById('reset-confirm-modal').hidden = true;
    });
    document.getElementById('reset-confirm-modal').addEventListener('click', (e) => {
      if (e.target.id === 'reset-confirm-modal') {
        document.getElementById('reset-confirm-modal').hidden = true;
      }
    });
    document.getElementById('reset-execute-btn').addEventListener('click', resetAllAppData);

    // 物理キーボード入力対応（ロック画面表示中）
    document.addEventListener('keydown', (e) => {
      if (!state.lock.active) return;
      if (!document.getElementById('reset-confirm-modal').hidden) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handlePasscodeDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handlePasscodeBackspace();
      } else if (e.key === 'Escape' && (state.lock.flow === 'settings-create' || state.lock.flow === 'settings-confirm')) {
        e.preventDefault();
        closeLockScreenAndRevealApp();
      }
    });

    // バックアップ
    document.getElementById('export-json-btn').addEventListener('click', exportJson);
    document.getElementById('export-csv-btn').addEventListener('click', exportCsv);
    document.getElementById('import-json-btn').addEventListener('click', () => {
      const fileInput = document.getElementById('import-file-input');
      fileInput.value = '';
      fileInput.click();
    });
    document.getElementById('import-file-input').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) importJsonFile(file);
    });

    // 編集モーダル
    document.getElementById('edit-modal-close').addEventListener('click', closeEditModal);
    document.getElementById('edit-cancel-btn').addEventListener('click', closeEditModal);
    document.getElementById('edit-save-btn').addEventListener('click', saveEditModal);
    document.getElementById('edit-modal').addEventListener('click', (e) => {
      if (e.target.id === 'edit-modal') closeEditModal();
    });
    document.getElementById('edit-is-pass').addEventListener('change', (e) => {
      document.getElementById('edit-weight-group').hidden = e.target.checked;
    });
    document.querySelectorAll('#edit-stamps .chip-toggle').forEach((btn) => {
      btn.addEventListener('click', () => btn.classList.toggle('active'));
    });
    document.querySelectorAll('#edit-moods .chip-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wasActive = btn.classList.contains('active');
        document.querySelectorAll('#edit-moods .chip-toggle').forEach((b) => b.classList.remove('active'));
        if (!wasActive) btn.classList.add('active');
      });
    });
  }

  /* ---------- Service Worker 登録 ---------- */

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (window.location.protocol !== 'https:' && window.location.protocol !== 'http:') return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js').catch((err) => {
        console.warn('Service Worker 登録をスキップしました:', err);
      });
    });
  }

  /* ---------- 初期化 ---------- */

  function init() {
    loadData();
    loadPasscode();
    applyTheme(state.settings.theme);
    updateHeaderMode();

    const today = getTodayString();
    const dateInput = document.getElementById('record-date');
    dateInput.max = today;
    document.getElementById('edit-date').max = today;

    bindEvents();
    loadDateIntoRecordForm(today);
    renderWelcomeBanner();
    renderPasscodeSettings();
    registerServiceWorker();

    // 初回アクセス時はパスコード設定画面、2回目以降ロックONならロック画面を表示
    if (!state.passcode.initialized) {
      openLockScreen('initial-create');
    } else if (state.passcode.enabled) {
      openLockScreen('unlock');
    } else {
      closeLockScreenAndRevealApp();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
