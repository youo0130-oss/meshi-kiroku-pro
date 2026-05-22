/** ui.js - UI描画・更新 */
const UI = (() => {
  let historyDate = new Date();
  let historyView = 'daily';
  let selectedDate = new Date(); // カレンダーで選択中の日付
  let weekOffset = 0; // 0=今週, -1=先週...

  // ローカルタイムで YYYY-MM-DD を返す（UTCズレ防止）
  function localDateStr(d) {
    const y = d.getFullYear(), m = String(d.getMonth()+1).padStart(2,'0'), day = String(d.getDate()).padStart(2,'0');
    return `${y}-${m}-${day}`;
  }
  function todayStr() { return localDateStr(new Date()); }
  function selectedDateStr() { return localDateStr(selectedDate); }
  function fmtDate(s) { const d=new Date(s+'T00:00:00'); return `${d.getMonth()+1}/${d.getDate()}(${'日月火水木金土'[d.getDay()]})`; }
  function fmtDateFull(s) { const d=new Date(s+'T00:00:00'); return `${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日`; }
  function mealEmoji(h) { if(h>=5&&h<10)return'🌅';if(h>=10&&h<14)return'☀️';if(h>=14&&h<17)return'🍪';if(h>=17&&h<22)return'🌙';return'🌃'; }
  function mealLabel(h) { if(h>=5&&h<10)return'朝食';if(h>=10&&h<14)return'昼食';if(h>=14&&h<17)return'間食';if(h>=17&&h<22)return'夕食';return'夜食'; }

  // --- 週の月曜日を取得 ---
  function getMonday(date) {
    const d = new Date(date);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day; // 月曜始まり
    d.setDate(d.getDate() + diff);
    d.setHours(0,0,0,0);
    return d;
  }

  // --- 週カレンダー描画 ---
  async function renderWeekCalendar() {
    const container = document.getElementById('week-days');
    const label = document.getElementById('week-label');
    if (!container) return;

    const today = new Date();
    today.setHours(0,0,0,0);
    const monday = getMonday(today);
    monday.setDate(monday.getDate() + weekOffset * 7);

    const sunday = new Date(monday);
    sunday.setDate(sunday.getDate() + 6);

    if (label) {
      label.textContent = `${monday.getMonth()+1}/${monday.getDate()} - ${sunday.getMonth()+1}/${sunday.getDate()}`;
    }

    const target = await DB.getSetting('targetCalories', 2000);
    const days = ['月','火','水','木','金','土','日'];
    let html = '';

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(d.getDate() + i);
      const ds = localDateStr(d);
      const summary = await DB.getDailySummary(ds);
      const isToday = ds === todayStr();
      const isSelected = ds === selectedDateStr();

      let statusClass = 'no-record';
      if (summary.mealCount > 0) {
        statusClass = summary.totalCalories >= target ? 'achieved' : 'under-goal';
      }

      html += `<div class="week-day ${statusClass} ${isToday?'today':''} ${isSelected?'selected':''}" data-date="${ds}">
        <span class="week-day-label">${days[i]}</span>
        <span class="week-day-num">${d.getDate()}</span>
      </div>`;
    }
    container.innerHTML = html;

    // クリックイベント
    container.querySelectorAll('.week-day').forEach(el => {
      el.addEventListener('click', async () => {
        selectedDate = new Date(el.dataset.date + 'T00:00:00');
        await renderWeekCalendar();
        await updateDashboard();
        await renderMeals();
      });
    });
  }

  function switchScreen(id) {
    document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
    document.getElementById('screen-'+id)?.classList.add('active');
    document.querySelector(`.nav-item[data-screen="${id}"]`)?.classList.add('active');
  }

  async function updateDashboard() {
    const dateStr = selectedDateStr();
    const s = await DB.getDailySummary(dateStr);
    const target = await DB.getSetting('targetCalories', 2000);
    const pct = Math.min(100, Math.round(s.totalCalories/target*100));
    const circ = 2*Math.PI*42, off = circ - circ*pct/100;
    const prog = document.getElementById('cal-progress');
    if(prog){prog.style.strokeDasharray=circ;prog.style.strokeDashoffset=off;}
    const v=document.getElementById('cal-value');if(v)v.textContent=s.totalCalories.toLocaleString();
    const t=document.getElementById('cal-target');if(t)t.textContent=`/ ${target.toLocaleString()}`;
    const tP=await DB.getSetting('targetProtein',60), tF=await DB.getSetting('targetFat',55), tC=await DB.getSetting('targetCarbs',250);
    _pfcBar('p',s.totalProtein,tP); _pfcBar('f',s.totalFat,tF); _pfcBar('c',s.totalCarbs,tC);

    if(dateStr === todayStr()) {
      _syncWidget(s.totalCalories, target, s.totalProtein, tP, s.totalFat, tF, s.totalCarbs, tC);
    }
  }

  async function _syncWidget(cal, goal, p, pGoal, f, fGoal, c, cGoal) {
    try {
      let blobId = await DB.getSetting('widgetBlobId');
      const payload = {
        name: "meshikiroku_widget",
        data: { cal, goal, p, pGoal, f, fGoal, c, cGoal, updated: new Date().toISOString() }
      };
      
      if(!blobId || blobId.includes('-')) {
        // jsonblob format has hyphens, restful-api doesn't (it's a hex string)
        const res = await fetch('https://api.restful-api.dev/objects', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json();
        if(json.id) { blobId = json.id; await DB.setSetting('widgetBlobId', blobId); }
      } else {
        const res = await fetch(`https://api.restful-api.dev/objects/${blobId}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if(!res.ok) {
           await DB.setSetting('widgetBlobId', null);
        }
      }
      const urlInput = document.getElementById('setting-widget-url');
      if(urlInput && blobId) urlInput.value = `https://api.restful-api.dev/objects/${blobId}`;
    } catch(e) { console.error('Widget sync failed', e); }
  }

  function _pfcBar(t,cur,tar) {
    const f=document.getElementById(`pfc-fill-${t}`);if(f)f.style.width=Math.min(100,cur/tar*100)+'%';
    const v=document.getElementById(`pfc-value-${t}`);if(v)v.textContent=`${cur}/${tar}g`;
  }

  async function renderMeals() {
    const dateStr = selectedDateStr();
    const meals = await DB.getMealsByDate(dateStr);
    const c = document.getElementById('meals-list'); if(!c)return;
    const isToday = dateStr === todayStr();
    if(!meals.length){
      c.innerHTML=`<div class="meals-empty"><div class="meals-empty-icon">🍽️</div><div>${isToday ? 'まだ食事が記録されていません' : fmtDate(dateStr) + ' の記録はありません'}</div>${isToday ? '<div style="font-size:0.75rem">下の入力欄から食事を入力しましょう</div>' : ''}</div>`;
      return;
    }
    c.innerHTML = [...meals].reverse().map(m => {
      const h=m.time?parseInt(m.time.split(':')[0]):12;
      return `<div class="meal-card" data-id="${m.id}"><div class="meal-card-header"><div><span class="meal-time">${mealEmoji(h)} ${m.time||'--:--'}</span> <span class="meal-type-badge">${m.mealType||mealLabel(h)}</span></div><div><button class="meal-edit" data-id="${m.id}" aria-label="編集">✏️</button><button class="meal-delete" data-id="${m.id}" aria-label="削除">✕</button></div></div><div class="meal-items">${(m.items||[]).map(i=>`<div class="meal-item-row"><span class="meal-item-name">${i.name}</span><span class="meal-item-cal">${i.calories}kcal</span></div>`).join('')}</div><div class="meal-total"><span>計 ${m.totalCalories||0}kcal</span><span style="color:var(--color-protein)">P${m.totalProtein||0}g</span><span style="color:var(--color-fat)">F${m.totalFat||0}g</span><span style="color:var(--color-carbs)">C${m.totalCarbs||0}g</span></div></div>`;
    }).join('');
    // 削除ボタン
    c.querySelectorAll('.meal-delete').forEach(b=>b.addEventListener('click',async e=>{e.stopPropagation();if(confirm('削除しますか？')){await DB.deleteMeal(Number(b.dataset.id));await renderMeals();await updateDashboard();await renderWeekCalendar();}}));
    // 編集ボタン
    c.querySelectorAll('.meal-edit').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();openEditModal(Number(b.dataset.id));}));
  }

  // --- 食事編集モーダル ---
  let editingMealId = null;

  async function openEditModal(mealId) {
    const dateStr = selectedDateStr();
    const meals = await DB.getMealsByDate(dateStr);
    const meal = meals.find(m => m.id === mealId);
    if (!meal) return;

    editingMealId = mealId;

    // アイテムリスト描画
    const itemsList = document.getElementById('edit-items-list');
    if (itemsList) {
      itemsList.innerHTML = (meal.items || []).map((item, idx) =>
        `<div class="edit-item-row">
          <input class="edit-item-name" value="${item.name}" data-idx="${idx}" data-field="name">
          <input class="edit-item-val" type="number" value="${item.calories}" data-idx="${idx}" data-field="calories" placeholder="kcal">
        </div>`
      ).join('');
    }

    // 合計値
    document.getElementById('edit-cal').value = meal.totalCalories || 0;
    document.getElementById('edit-protein').value = meal.totalProtein || 0;
    document.getElementById('edit-fat').value = meal.totalFat || 0;
    document.getElementById('edit-carbs').value = meal.totalCarbs || 0;

    document.getElementById('modal-edit-meal')?.classList.add('active');
  }

  async function saveEditMeal() {
    if (editingMealId === null) return;
    const dateStr = selectedDateStr();
    const meals = await DB.getMealsByDate(dateStr);
    const meal = meals.find(m => m.id === editingMealId);
    if (!meal) return;

    // アイテム更新
    const itemRows = document.querySelectorAll('#edit-items-list .edit-item-row');
    itemRows.forEach((row, idx) => {
      if (meal.items && meal.items[idx]) {
        const nameInput = row.querySelector('[data-field="name"]');
        const calInput = row.querySelector('[data-field="calories"]');
        if (nameInput) meal.items[idx].name = nameInput.value;
        if (calInput) meal.items[idx].calories = parseInt(calInput.value) || 0;
      }
    });

    // 合計値更新
    meal.totalCalories = parseInt(document.getElementById('edit-cal').value) || 0;
    meal.totalProtein = parseInt(document.getElementById('edit-protein').value) || 0;
    meal.totalFat = parseInt(document.getElementById('edit-fat').value) || 0;
    meal.totalCarbs = parseInt(document.getElementById('edit-carbs').value) || 0;

    await DB.updateMeal(meal);
    document.getElementById('modal-edit-meal')?.classList.remove('active');
    editingMealId = null;

    await renderMeals();
    await updateDashboard();
    await renderWeekCalendar();
    showToast('記録を更新しました');
  }

  async function renderTemplateChips() {
    const ts=await DB.getAllTemplates(),c=document.getElementById('template-chips');if(!c)return;
    c.innerHTML=ts.map(t=>`<button class="template-chip" data-desc="${t.description}">${t.name}</button>`).join('');
  }

  async function renderHistory() {
    const navL=document.getElementById('date-nav-label');
    if(historyView==='daily'){
      const dates=[];for(let i=6;i>=0;i--){const d=new Date(historyDate);d.setDate(d.getDate()-i);dates.push(localDateStr(d));}
      if(navL)navL.textContent=`${fmtDate(dates[0])} - ${fmtDate(dates[6])}`;
      const cd=[];let tP=0,tF=0,tC=0;
      for(const ds of dates){const s=await DB.getDailySummary(ds);const d=new Date(ds+'T00:00:00');cd.push({label:'日月火水木金土'[d.getDay()],calories:s.totalCalories});tP+=s.totalProtein;tF+=s.totalFat;tC+=s.totalCarbs;}
      const target=await DB.getSetting('targetCalories',2000);
      const cc=document.getElementById('calorie-chart');if(cc)Chart.drawBar(cc,cd,target);
      const pc=document.getElementById('pfc-chart');if(pc)Chart.drawDonut(pc,tP,tF,tC);
      _renderHistList(dates);
    } else {
      const weeks=[];
      for(let w=3;w>=0;w--){const we=new Date(historyDate);we.setDate(we.getDate()-w*7);const ws=new Date(we);ws.setDate(ws.getDate()-6);const ss=localDateStr(ws),es=localDateStr(we);const ms=await DB.getMealsByDateRange(ss,es);let tc=0,days=new Set();ms.forEach(m=>{tc+=m.totalCalories||0;days.add(m.date);});weeks.push({label:`${ws.getMonth()+1}/${ws.getDate()}`,calories:days.size?Math.round(tc/days.size):0});}
      if(navL)navL.textContent='週別平均';
      const target=await DB.getSetting('targetCalories',2000);
      const cc=document.getElementById('calorie-chart');if(cc)Chart.drawBar(cc,weeks,target);
    }
  }

  async function _renderHistList(dates) {
    const c=document.getElementById('history-list');if(!c)return;let h='';
    for(const ds of [...dates].reverse()){const s=await DB.getDailySummary(ds);if(!s.mealCount)continue;h+=`<div class="history-day"><div><div class="history-day-date">${fmtDate(ds)}</div><div class="history-day-sub">${s.mealCount}食 P${s.totalProtein}g F${s.totalFat}g C${s.totalCarbs}g</div></div><div class="history-day-cal">${s.totalCalories.toLocaleString()} kcal</div></div>`;}
    c.innerHTML=h||'<div class="meals-empty"><div class="meals-empty-icon">📊</div><div>この期間のデータはありません</div></div>';
  }

  async function renderSettings() {
    const ak=document.getElementById('setting-apikey');if(ak)ak.value=await DB.getSetting('apiKey','');
    const sc=document.getElementById('setting-calories');if(sc)sc.value=await DB.getSetting('targetCalories',2000);
    const sp=document.getElementById('setting-protein');if(sp)sp.value=await DB.getSetting('targetProtein',60);
    const sf=document.getElementById('setting-fat');if(sf)sf.value=await DB.getSetting('targetFat',55);
    const scc=document.getElementById('setting-carbs');if(scc)scc.value=await DB.getSetting('targetCarbs',250);
    const blobId=await DB.getSetting('widgetBlobId');
    const urlInput=document.getElementById('setting-widget-url');
    if(urlInput) urlInput.value = blobId ? `https://api.restful-api.dev/objects/${blobId}` : 'データ作成中...';
    await renderTemplateListSettings();
  }

  async function renderTemplateListSettings() {
    const ts=await DB.getAllTemplates(),c=document.getElementById('template-list');if(!c)return;
    if(!ts.length){c.innerHTML='<p style="color:var(--text-muted);font-size:0.8rem;text-align:center;padding:12px">テンプレートがありません</p>';return;}
    c.innerHTML=ts.map(t=>`<div class="template-item" data-id="${t.id}"><div class="template-item-info"><h4>${t.name}</h4><p>${t.description} (${t.calories||0}kcal)</p></div><div class="template-item-actions"><button class="tpl-delete" data-id="${t.id}">🗑️</button></div></div>`).join('');
  }

  function showToast(msg,type='success'){const c=document.getElementById('toast-container');if(!c)return;const t=document.createElement('div');t.className=`toast ${type}`;t.textContent=msg;c.appendChild(t);setTimeout(()=>{t.style.opacity='0';t.style.transform='translateY(-10px)';t.style.transition='all 0.3s';setTimeout(()=>t.remove(),300);},3000);}
  function setLoading(on){const d=document.getElementById('loading-dots'),b=document.getElementById('send-btn'),i=document.getElementById('meal-input');if(d)d.classList.toggle('active',on);if(b)b.disabled=on;if(i)i.disabled=on;}

  return {
    switchScreen, updateDashboard, renderMeals, renderTemplateChips,
    renderHistory, renderSettings, renderTemplateListSettings,
    showToast, setLoading,
    renderWeekCalendar, saveEditMeal, openEditModal,
    todayStr, selectedDateStr,
    historyDate:()=>historyDate, setHistoryDate:(d)=>{historyDate=d;},
    historyView:()=>historyView, setHistoryView:(v)=>{historyView=v;},
    weekOffset:()=>weekOffset, setWeekOffset:(o)=>{weekOffset=o;}
  };
})();
