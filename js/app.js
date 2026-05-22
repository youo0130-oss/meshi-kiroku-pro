/** app.js - メインアプリケーション */
(async function() {
  await DB.openDB();
  await UI.renderWeekCalendar();
  await UI.updateDashboard();
  await UI.renderMeals();
  await UI.renderTemplateChips();

  const apiKey = await DB.getSetting('apiKey');
  if (!apiKey) { UI.switchScreen('settings'); UI.showToast('APIキーを設定してください','error'); }

  // --- ナビゲーション ---
  document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',async()=>{
    const s=b.dataset.screen; UI.switchScreen(s);
    if(s==='history')await UI.renderHistory();
    if(s==='settings')await UI.renderSettings();
    if(s==='home'){await UI.renderWeekCalendar();await UI.updateDashboard();await UI.renderMeals();await UI.renderTemplateChips();}
  }));

  // --- 週カレンダーナビ ---
  document.getElementById('week-prev')?.addEventListener('click',async()=>{
    UI.setWeekOffset(UI.weekOffset()-1);
    await UI.renderWeekCalendar();
  });
  document.getElementById('week-next')?.addEventListener('click',async()=>{
    UI.setWeekOffset(UI.weekOffset()+1);
    await UI.renderWeekCalendar();
  });

  // --- 送信 ---
  async function handleSend(){
    const input=document.getElementById('meal-input'),text=input?.value.trim();if(!text)return;
    const ak=await DB.getSetting('apiKey');if(!ak){UI.showToast('APIキーを設定してください','error');UI.switchScreen('settings');return;}
    UI.setLoading(true);
    try{
      const r=await AI.estimateNutrition(text);const now=new Date(),h=now.getHours();
      let mt='昼食';if(h>=22||h<5)mt='夜食';else if(h>=17)mt='夕食';else if(h>=14)mt='間食';else if(h>=10)mt='昼食';else if(h>=5)mt='朝食';
      await DB.addMeal({date:UI.selectedDateStr(),time:`${String(h).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`,mealType:mt,description:text,items:r.items,totalCalories:r.totalCalories,totalProtein:r.totalProtein,totalFat:r.totalFat,totalCarbs:r.totalCarbs});
      input.value='';await UI.renderMeals();await UI.updateDashboard();await UI.renderWeekCalendar();
      UI.showToast(`${r.totalCalories}kcal を記録しました`);
      document.getElementById('meals-list')?.scrollTo(0,0);
    }catch(e){
      const msgs={API_KEY_MISSING:'APIキー未設定',API_KEY_INVALID:'APIキー無効',RATE_LIMITED:'API制限。少し待って再試行',NETWORK_ERROR:'ネットワークエラー',PARSE_ERROR:'AI応答解析失敗',EMPTY_RESPONSE:'AI応答なし',INVALID_FORMAT:'応答形式不正',API_ERROR:'APIエラー'};
      UI.showToast(msgs[e.message]||e.message,'error');
    }finally{UI.setLoading(false);}
  }
  document.getElementById('send-btn')?.addEventListener('click',handleSend);
  document.getElementById('meal-input')?.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();handleSend();}});

  // --- テンプレチップ ---
  document.getElementById('template-chips')?.addEventListener('click',e=>{const c=e.target.closest('.template-chip');if(c){const i=document.getElementById('meal-input');if(i){i.value=c.dataset.desc;i.focus();}}});

  // --- 履歴操作 ---
  document.querySelectorAll('.view-toggle button').forEach(b=>b.addEventListener('click',async()=>{document.querySelectorAll('.view-toggle button').forEach(x=>x.classList.remove('active'));b.classList.add('active');UI.setHistoryView(b.dataset.view);await UI.renderHistory();}));
  document.getElementById('date-prev')?.addEventListener('click',async()=>{const d=UI.historyDate();d.setDate(d.getDate()-7);UI.setHistoryDate(d);await UI.renderHistory();});
  document.getElementById('date-next')?.addEventListener('click',async()=>{const d=UI.historyDate();d.setDate(d.getDate()+7);UI.setHistoryDate(d);await UI.renderHistory();});

  // --- 設定保存 ---
  document.getElementById('save-settings')?.addEventListener('click',async()=>{
    const ak=document.getElementById('setting-apikey')?.value.trim();if(ak)await DB.setSetting('apiKey',ak);
    await DB.setSetting('targetCalories',parseInt(document.getElementById('setting-calories')?.value)||2000);
    await DB.setSetting('targetProtein',parseInt(document.getElementById('setting-protein')?.value)||60);
    await DB.setSetting('targetFat',parseInt(document.getElementById('setting-fat')?.value)||55);
    await DB.setSetting('targetCarbs',parseInt(document.getElementById('setting-carbs')?.value)||250);
    await UI.updateDashboard();await UI.renderWeekCalendar();UI.showToast('設定を保存しました');
  });
  
  document.getElementById('copy-widget-url')?.addEventListener('click', () => {
    const el = document.getElementById('setting-widget-url');
    if(el && el.value && el.value !== 'データ作成中...') {
      navigator.clipboard.writeText(el.value).then(() => {
        UI.showToast('URLをコピーしました');
      }).catch(() => UI.showToast('コピーに失敗しました', 'error'));
    }
  });

  // --- テンプレート ---
  document.getElementById('add-template-btn')?.addEventListener('click',()=>document.getElementById('modal-template')?.classList.add('active'));
  document.querySelectorAll('.modal-close').forEach(b=>b.addEventListener('click',()=>b.closest('.modal-overlay')?.classList.remove('active')));
  document.querySelectorAll('.modal-overlay').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)m.classList.remove('active');}));
  document.getElementById('save-template')?.addEventListener('click',async()=>{
    const n=document.getElementById('tpl-name')?.value.trim(),d=document.getElementById('tpl-desc')?.value.trim();
    if(!n||!d){UI.showToast('名前と内容を入力','error');return;}
    await DB.addTemplate({name:n,description:d,calories:parseInt(document.getElementById('tpl-cal')?.value)||0,protein:parseInt(document.getElementById('tpl-protein')?.value)||0,fat:parseInt(document.getElementById('tpl-fat')?.value)||0,carbs:parseInt(document.getElementById('tpl-carbs')?.value)||0});
    ['tpl-name','tpl-desc','tpl-cal','tpl-protein','tpl-fat','tpl-carbs'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
    document.getElementById('modal-template')?.classList.remove('active');
    await UI.renderTemplateListSettings();await UI.renderTemplateChips();UI.showToast('テンプレート追加');
  });
  document.getElementById('template-list')?.addEventListener('click',async e=>{const d=e.target.closest('.tpl-delete');if(d){await DB.deleteTemplate(Number(d.dataset.id));await UI.renderTemplateListSettings();await UI.renderTemplateChips();UI.showToast('削除しました');}});

  // --- 食事編集保存 ---
  document.getElementById('save-edit-meal')?.addEventListener('click',()=>UI.saveEditMeal());

  // --- Service Worker ---
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
