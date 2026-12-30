// The clock works offline. Weather is opt-in: only a manually entered city is looked up.
export const clockMarkup = `
  <section id="boardClock" class="glass-panel" aria-label="日期与天气">
    <div class="clock-top">
      <time id="boardTime"></time>
      <div class="clock-weather">
        <span id="boardTemp"></span>
        <button type="button" id="cityButton" aria-label="设置天气城市">设置天气城市</button>
      </div>
    </div>
    <div class="clock-meta">
      <span class="clock-date-line"><time id="boardDate"></time><span class="clock-dot"> · </span><span id="boardLunar"></span></span>
      <span id="tempRange"></span>
    </div>
    <button type="button" id="clockTimerPill" class="clock-timer-pill" hidden aria-label="查看专注计时"></button>
    <div class="clock-bottom">
      <div id="daySummary"></div>
      <div id="dayRows"></div>
    </div>
    <form id="cityForm" class="hidden">
      <label for="boardCity">天气城市</label>
      <input id="boardCity" maxlength="48" placeholder="输入城市，留空关闭天气" autocomplete="off" />
      <small>仅将填写的城市发送到 Open-Meteo，不获取定位</small>
      <div class="city-actions">
        <button type="button" id="cityCancel" class="city-btn">取消</button>
        <button type="submit" id="citySave" class="city-btn primary">保存</button>
      </div>
    </form>
  </section>`;

export const clockStyle = `
  #boardClock {
    position: relative;
    flex-direction: column;
    gap: 8px;
    padding: 16px 18px 14px;
    color: rgb(var(--ink) / .94);
    font: 13px/1.4 -apple-system, "SF Pro Display", "PingFang SC", sans-serif;
    font-variant-numeric: tabular-nums;
  }
  .clock-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    -webkit-app-region: drag;
  }
  #boardClock:has(#cityForm:not(.hidden)) .clock-top { -webkit-app-region: no-drag; }
  #boardTime {
    font-size: 42px;
    font-weight: 300;
    line-height: 1.05;
    letter-spacing: -0.03em;
    white-space: nowrap;
  }
  .clock-weather {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    -webkit-app-region: no-drag;
  }
  #boardTemp {
    font-size: 22px;
    font-weight: 400;
    line-height: 1;
    white-space: nowrap;
  }
  #boardTemp small { font-size: 13px; opacity: .82; }
  #cityButton {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    max-width: 130px;
    padding: 2px 6px;
    border: 0;
    border-radius: 6px;
    background: rgb(var(--ink) / .06);
    color: var(--secondary);
    cursor: pointer;
    font-size: 11.5px;
    line-height: 1.4;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  #cityButton:hover { background: var(--surface-hover); color: var(--accent); }
  #cityButton svg { width: 13px; height: 13px; flex-shrink: 0; }

  .clock-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    color: var(--secondary);
    font-size: 12px;
    white-space: nowrap;
  }
  .clock-date-line { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .clock-dot { opacity: .5; }
  #tempRange { color: var(--muted); font-size: 11.5px; flex-shrink: 0; }

  .clock-timer-pill {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    height: 22px;
    padding: 0 9px;
    border: 1px solid rgb(255 151 0 / .36);
    border-radius: 99px;
    background: rgb(255 151 0 / .14);
    color: var(--accent);
    cursor: pointer;
    font-size: 11px;
    font-weight: 550;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    -webkit-app-region: no-drag;
  }
  .clock-timer-pill:hover { background: rgb(255 151 0 / .22); }
  .clock-timer-pill[hidden] { display: none; }

  .clock-bottom {
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-height: 0;
  }
  #daySummary {
    color: var(--accent);
    font-size: 11.5px;
    font-weight: 550;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-bottom: 2px;
  }
  .day-row {
    height: 24px;
    font-size: 12px;
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    align-items: center;
    gap: 4px;
    color: var(--secondary);
  }
  .day-row span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .day-row span:nth-child(2) { text-align: center; }
  .day-row span:last-child { justify-self: end; text-align: right; }
  .day-row.agenda { grid-template-columns: auto minmax(0, 1fr); gap: 8px; }
  .day-row.agenda span:first-child { color: var(--muted); }
  .day-row.agenda span:last-child { justify-self: stretch; text-align: left; }
  .clock-empty { color: var(--muted); font-size: 11.5px; line-height: 24px; }

  #cityForm {
    position: absolute;
    inset: 12px;
    padding: 14px 16px;
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    -webkit-app-region: no-drag;
    background: var(--popover);
    box-shadow: 0 10px 26px rgb(0 0 0 / .28);
    text-shadow: none;
    font-size: 12.5px;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  #cityForm label { font-weight: 600; color: var(--text); }
  #boardCity {
    width: 100%;
    height: 32px;
    margin: 8px 0 6px;
    padding: 0 9px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: rgb(var(--ink) / .06);
    color: var(--text);
    font-size: 12.5px;
  }
  #boardCity:focus { border-color: var(--accent); outline: none; }
  #cityForm small { display: block; color: var(--muted); font-size: 11px; margin-bottom: 12px; }
  .city-actions { display: flex; justify-content: flex-end; gap: 8px; }
  .city-btn {
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 12px;
  }
  .city-btn:hover { background: var(--surface-hover); color: var(--text); }
  .city-btn.primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--check-ink);
    font-weight: 600;
  }
  .city-btn.primary:hover { filter: brightness(1.07); }
`;

export const clockScript = `
    function formatCompactDate(now) {
      return (now.getMonth() + 1) + '月' + now.getDate() + '日 周' + '日一二三四五六'[now.getDay()];
    }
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
    function renderClockTimerPill() {
      const pill = $('clockTimerPill');
      if (!pill) return;
      const timer = payload?.focusTimer;
      const remMs = timer?.active
        ? (timer.paused ? Math.max(0, timer.remainingMs || 0) : (timer.endAt ? Math.max(0, timer.endAt - Date.now()) : Math.max(0, timer.remainingMs || 0)))
        : 0;
      if (!timer?.active || (!timer.paused && remMs <= 0)) {
        pill.hidden = true;
        return;
      }
      pill.hidden = false;
      const prefix = timer.paused ? '⏸ ' : '⏱ ';
      const suffix = timer.label ? ' · ' + timer.label : (timer.paused ? ' · 已暂停' : '');
      pill.textContent = prefix + fmtDurationMs(remMs) + suffix;
    }
    function renderBoardClock() {
      renderClockTimerPill();
      if (!payload || !$('boardClock').clientWidth) return;
      const now = new Date();
      $('boardTime').textContent = fmtTime(now);
      $('boardDate').textContent = formatCompactDate(now);
      const lunarLabel = lunarDate(now)[1];
      $('boardLunar').textContent = lunarLabel;
      const dot = $('boardClock').querySelector('.clock-dot');
      if (dot) dot.hidden = !lunarLabel;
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
      $('boardTemp').innerHTML = data ? escapeHtml(String(data.degrees)) + '<small>°C</small>' : '';
      $('tempRange').textContent = data?.days[0][2] || '';
      if (data) {
        const labelSpan = document.createElement('span');
        labelSpan.textContent = data.name + ' ' + weatherText(data.code);
        $('cityButton').replaceChildren(weatherGlyph(data.code), labelSpan);
      } else {
        $('cityButton').textContent = !city ? '设置天气' : weather?.failed ? '天气不可用' : '获取中…';
      }
      $('cityButton').title = data ? '天气数据 · Open-Meteo，点击更改城市' : '设置天气城市';
      $('daySummary').textContent = data ? '未来三天天气' : '近期日程';
      const rows = data
        ? data.days.slice(1)
        : upcoming.slice(0, 3).map(t => [dayGroup(t.nextRunAt) + ' ' + fmtTime(t.nextRunAt), t.title]);
      if (!rows.length) {
        $('dayRows').innerHTML = '<div class="clock-empty">暂无近期日程</div>';
      } else {
        $('dayRows').innerHTML = rows.map(row =>
          '<div class="day-row' + (data ? '' : ' agenda') + '">' +
            row.map(v => '<span>' + escapeHtml(v) + '</span>').join('') +
          '</div>'
        ).join('');
      }
    }
    document.addEventListener('visibilitychange', renderBoardClock);
    $('clockTimerPill').onclick = () => bridge.setOptions({ tab: 'timer' });
    $('cityButton').onclick = () => {
      $('boardCity').value = payload?.weatherCity || '';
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
