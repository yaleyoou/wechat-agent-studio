// The clock works offline. Weather is opt-in: only a manually entered city is looked up.
export const clockMarkup = `
  <section id="boardClock" class="glass-panel" aria-label="日期与天气">
    <div class="clock-pair"><time id="boardTime"></time><span id="boardTemp"></span></div>
    <div class="clock-pair"><time id="boardDate"></time><span id="tempRange"></span></div>
    <div class="clock-pair clock-lunar"><span id="boardLunar"></span>
      <button id="cityButton" aria-label="设置天气城市">设置天气城市</button>
    </div>
    <div id="daySummary"></div>
    <div id="dayRows"></div>
    <form id="cityForm" class="hidden">
      <label for="boardCity">天气城市</label>
      <input id="boardCity" maxlength="48" placeholder="输入城市，留空关闭天气" autocomplete="off" />
      <small>仅将填写的城市发送到 Open-Meteo，不获取定位</small>
      <button type="button" id="cityCancel">取消</button><button>保存</button>
    </form>
  </section>`;

export const clockStyle = `
  #boardClock {
    position: relative;
    padding: 15px 19px 0 17.5px;
    color: rgb(var(--ink) / .94);
    font: 14px/21px -apple-system, 'PingFang SC', sans-serif;
    font-variant-numeric: tabular-nums;
  }
  .clock-pair { display: flex; align-items: center; justify-content: space-between; gap: 6px; white-space: nowrap; }
  .clock-pair:first-child { height: 52px; -webkit-app-region: drag; }
  #boardTime { transform: translateY(1.5px); font-size: 46px; font-weight: 400; letter-spacing: -.7px; }
  #boardTemp { font-size: 37px; padding-right: 4px; transform: translateY(5.5px); }
  #boardClock:has(#cityForm:not(.hidden)) .clock-pair { -webkit-app-region: no-drag; }
  #boardTemp small { font-size: 17px; }
  .clock-lunar { margin-top: 17px; }
  #boardClock button { padding: 0; border: 0; background: transparent; cursor: pointer; }
  #boardClock button:hover { color: var(--accent); }
  #cityButton, #daySummary, .day-row span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #daySummary { color: var(--accent); margin: 7px 0 6px; height: 21px; }
  .day-row { height: 28px; font-size: 12px; display: grid; grid-template-columns: 1fr 1fr 1fr; align-items: center; gap: 4px; }
  .day-row span:nth-child(2) { text-align: center; }
  .day-row span:last-child { justify-self: end; text-align: center; width: min(100%, 86px); }
  #cityButton svg { width: 16px; height: 16px; margin-inline: 5px; vertical-align: -3px; }
  .day-row.agenda { grid-template-columns: 1fr 2fr; }
  .day-row.agenda span:last-child { width: 100%; text-align: left; }
  #cityForm {
    position: absolute; inset: 16px; padding: 18px; border-radius: 7px; -webkit-app-region: no-drag;
    background: var(--popover); text-shadow: none; font-size: 13px;
  }
  #boardCity { width: 100%; background: var(--surface-hover); color: inherit; padding: 6px; border: 0; margin: 10px 0; }
  #cityForm small { display: block; color: var(--muted); margin-bottom: 16px; }
  #cityForm button { margin-right: 20px; }
`;

export const clockScript = `
    const fullDate = new Intl.DateTimeFormat('zh-CN', {month:'long', day:'numeric', weekday:'long'});
    function weatherText(code) {
      if (code === 0) return '晴';
      if (code === 1 || code === 2) return '多云';
      if (code === 3) return '阴';
      if (code === 45 || code === 48) return '雾';
      if (code >= 95) return '雷雨';
      if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '雪';
      if (code >= 80 && code <= 82) return '阵雨';
      if (code >= 51 && code <= 67) return code === 63 ? '中雨' : code === 65 ? '大雨' : '雨';
      return '—';
    }
    function weatherGlyph(code) {
      const icon = document.createElementNS('http://www.w3.org/2000/svg','svg');
      icon.setAttribute('viewBox','0 0 24 24');
      icon.setAttribute('aria-hidden','true');
      const sun = '<circle cx="12" cy="12" r="4.2"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>';
      const cloud = '<path d="M7 17a5 5 0 1 1 2-9.6A6 6 0 0 1 20 11a3.1 3.1 0 0 1-1 6Z"/>';
      const partSun = '<path d="M13 6a4 4 0 0 1 6 4M15 1v1m6 1-1 1m3 4h-1"/>';
      const rain = '<path d="m8 20-1 2m6-2-1 2m6-2-1 2"/>';
      icon.innerHTML = '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">' +
        (code === 0 ? sun : code < 3 ? partSun + '<g transform="translate(-1,5) scale(.87)">' + cloud + '</g>' : cloud + (weatherText(code).includes('雨') ? rain : '')) + '</g>';
      return icon;
    }
    async function fetchWeather(city) {
      async function query(url) {
        const res = await fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000)});
        if (!res.ok) throw new Error('weather unavailable');
        return res.json();
      }
      const locations = await query('https://geocoding-api.open-meteo.com/v1/search?language=zh&count=1&name=' + encodeURIComponent(city));
      const place = locations.results?.[0];
      if (!place) throw new Error('unknown city');
      const params = new URLSearchParams({latitude: place.latitude, longitude: place.longitude, timezone: 'auto',
        current: 'temperature_2m,weather_code', daily: 'weather_code,temperature_2m_max,temperature_2m_min', forecast_days: '4'});
      const {current, daily} = await query('https://api.open-meteo.com/v1/forecast?' + params);
      if (!Number.isFinite(current?.temperature_2m) || daily?.time?.length !== 4) throw new Error('missing weather');
      const days = daily.time.map((day,i) => {
        const hi = daily.temperature_2m_max[i], lo = daily.temperature_2m_min[i];
        const range = Number.isFinite(hi) && Number.isFinite(lo) ? Math.round(hi) + ' / ' + Math.round(lo) + '°C' : '—';
        return [day.slice(5,7) + '月' + day.slice(8,10) + '日', weatherText(daily.weather_code[i]), range];
      });
      return {name:place.name, degrees: Math.round(current.temperature_2m), code:current.weather_code, days};
    }
    let weather = null;
    function renderBoardClock() {
      if (!payload || !$('boardClock').clientWidth) return;
      const now = new Date();
      $('boardTime').textContent = fmtTime(now);
      $('boardDate').textContent = fullDate.format(now).replace('星期','　星期');
      $('boardLunar').textContent = lunarDate(now)[1];
      const city = payload.weatherCity || '';
      if (!city) weather = null;
      if (city && !document.hidden && (weather?.city !== city || Date.now() > weather.expires)) {
        const request = weather = {city, expires:Date.now() + 1800000};
        fetchWeather(city).then(data => { request.data = data; }).catch(() => {
          request.failed = true;
          request.expires = Date.now() + 300000;
        }).finally(() => { if (weather === request) renderBoardClock(); });
      }
      const data = weather?.data;
      const upcoming = (payload.scheduledTasks || []).filter(t => t.enabled && t.status === 'active' && t.nextRunAt)
        .sort((a,b) => a.nextRunAt - b.nextRunAt);
      $('boardTemp').innerHTML = data ? data.degrees + '<small>°C</small>' : '';
      $('tempRange').textContent = data?.days[0][2] || '';
      if (data) $('cityButton').replaceChildren(data.name, weatherGlyph(data.code), weatherText(data.code));
      else $('cityButton').textContent = !city ? '设置天气城市' : weather?.failed ? '天气不可用 · 更换城市' : '正在获取天气…';
      $('cityButton').title = data ? '天气数据 · Open-Meteo，点击更改城市' : '设置天气城市';
      $('daySummary').textContent = data ? (upcoming.length ? dayGroup(upcoming[0].nextRunAt) + ' ' + fmtTime(upcoming[0].nextRunAt) + '  ' + upcoming[0].title : '未来三天 · Open-Meteo') : '近期日程';
      const rows = data ? data.days.slice(1) : upcoming.slice(0,3).map(t => [dayGroup(t.nextRunAt) + ' ' + fmtTime(t.nextRunAt), t.title]);
      $('dayRows').innerHTML = rows.map(row => '<div class="day-row' + (data ? '' : ' agenda') + '">' + row.map(v => '<span>' + escapeHtml(v) + '</span>').join('') + '</div>').join('');
      if (!rows.length) $('dayRows').textContent = '暂无日程';
    }
    document.addEventListener('visibilitychange', renderBoardClock);
    $('cityButton').onclick = () => {
      $('boardCity').value = payload.weatherCity || '';
      $('cityForm').classList.remove('hidden');
      $('boardCity').focus();
    };
    $('cityCancel').onclick = () => $('cityForm').classList.add('hidden');
    $('cityForm').onsubmit = event => {
      event.preventDefault();
      weather = null;
      bridge.setOptions({weatherCity: $('boardCity').value.trim()});
      $('cityCancel').click();
    };
`;
