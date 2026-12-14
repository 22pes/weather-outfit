// ===== 상수 =====

// 한글 도시 이름 → API 검색용 영문 이름
const KO_TO_EN = {
  '서울': 'Seoul', '부산': 'Busan', '대구': 'Daegu', '인천': 'Incheon',
  '광주': 'Gwangju', '대전': 'Daejeon', '울산': 'Ulsan', '세종': 'Sejong',
  '수원': 'Suwon', '제주': 'Jeju', '전주': 'Jeonju', '창원': 'Changwon',
  '청주': 'Cheongju', '춘천': 'Chuncheon', '강릉': 'Gangneung', '속초': 'Sokcho',
  '여수': 'Yeosu', '경주': 'Gyeongju', '포항': 'Pohang', '천안': 'Cheonan',
  '도쿄': 'Tokyo', '파리': 'Paris', '런던': 'London', '뉴욕': 'New York',
};

// WMO 날씨 코드 → 한글 문구
const WEATHER_TEXT = {
  0: '맑음', 1: '대체로 맑음', 2: '구름 조금', 3: '흐림',
  45: '안개', 48: '안개',
  51: '이슬비', 53: '이슬비', 55: '이슬비',
  61: '비', 63: '비', 65: '강한 비',
  71: '눈', 73: '눈', 75: '폭설',
  80: '소나기', 81: '소나기', 82: '강한 소나기',
  95: '뇌우', 96: '뇌우', 99: '뇌우',
};

// 보정된 체감온도 기준 룩 (기준 온도 내림차순)
const LOOKS = [
  [28, 'short'],
  [17, 'cardigan'],
  [12, 'jacket'],
  [-Infinity, 'padding'],
];

const LOOK_LABELS = {
  short: '반팔 + 반바지',
  cardigan: '긴팔 + 가디건',
  jacket: '자켓 + 니트',
  padding: '코트 · 패딩 + 목도리',
};

// 룩별 미리 만들어 둔 캐릭터 이미지 (rain은 비 오는 날 우비 이미지)
const LOOK_IMAGES = {
  short: 'img/look-short.png',
  cardigan: 'img/look-cardigan.png',
  jacket: 'img/look-jacket.png',
  padding: 'img/look-padding.png',
  rain: 'img/look-rain.png',
};

// 룩별 구체적인 옷 구성
const LOOK_ITEMS = {
  short: ['상의: 반팔 티셔츠', '하의: 반바지', '신발: 통풍이 잘 되는 운동화'],
  cardigan: ['상의: 긴팔 셔츠', '겉옷: 얇은 가디건', '하의: 긴바지'],
  jacket: ['상의: 니트', '겉옷: 자켓', '하의: 긴바지'],
  padding: ['겉옷: 패딩 또는 긴 코트', '목: 목도리', '하의: 긴바지 · 따뜻한 신발'],
};

// 비 오는 날 옷 구성
const RAIN_ITEMS = ['겉옷: 우비', '신발: 방수 신발', '하의: 긴바지'];

// 민감도 슬라이더 값(-3~3)별 문구
const SENS_LABELS = {
  '-3': '더위를 많이 느껴요',
  '-2': '더위를 조금 느껴요',
  '-1': '약간 더위를 느껴요',
  '0': '보통 (기본값)',
  '1': '약간 추위를 느껴요',
  '2': '추위를 조금 느껴요',
  '3': '추위를 많이 느껴요',
};

const SENS_KEY = 'clothingSensitivity';

const MESSAGES = {
  NO_RESULT: '검색 결과가 없어요. 도시 이름을 다시 확인하거나 영문(예: Busan)으로 입력해 보세요.',
  REQUEST_FAILED: '날씨 정보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.',
};

// 외부 라이브러리 인스턴스
let hourlyChart = null;
let hourlySwiper = null;

// ===== 추천 및 데이터 가공 (순수 함수) =====

function pickLook(temp) {
  return LOOKS.find(function (item) { return temp >= item[0]; })[1];
}

function isRain(code) {
  return (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95 && code <= 99);
}

// 현재 시각 이후 24시간 데이터를 카드·차트용 배열로 변환
function buildHours(hourly, nowIso) {
  let start = hourly.time.indexOf(nowIso);
  if (start < 0) start = 0;

  return hourly.time.slice(start, start + 24).map(function (t, i) {
    const idx = start + i;
    return {
      label: t.slice(11, 16),
      temp: hourly.temperature_2m[idx],
      feels: hourly.apparent_temperature[idx],
      rain: hourly.precipitation_probability[idx],
    };
  });
}

function loadSensitivity() {
  try {
    const v = Number(JSON.parse(localStorage.getItem(SENS_KEY)));
    return Number.isInteger(v) && v >= -3 && v <= 3 ? v : 0;
  } catch (e) {
    return 0;
  }
}

function saveSensitivity(level) {
  try {
    localStorage.setItem(SENS_KEY, JSON.stringify(level));
  } catch (e) {
    // 저장 실패해도 기능은 동작하도록 무시
  }
}

// ===== 외부 라이브러리 렌더링 =====

// Chart.js: 기온과 체감온도 추이를 선 그래프로 그림
function renderChart(hours) {
  if (!window.Chart) return;

  if (hourlyChart) hourlyChart.destroy();

  hourlyChart = new Chart(document.getElementById('hourlyChart'), {
    type: 'line',
    data: {
      labels: hours.map(function (h) { return h.label; }),
      datasets: [
        {
          label: '기온(℃)',
          data: hours.map(function (h) { return h.temp; }),
          borderColor: '#4a6fa5',
          backgroundColor: 'rgba(74, 111, 165, 0.1)',
          fill: true,
          tension: 0.35,
          pointRadius: 2,
        },
        {
          label: '체감온도(℃)',
          data: hours.map(function (h) { return h.feels; }),
          borderColor: '#e76f51',
          borderDash: [5, 5],
          tension: 0.35,
          pointRadius: 2,
        },
      ],
    },
    options: {
      responsive: true,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom' } },
    },
  });
}

// Swiper: 시간별 카드 + jQuery 등장 효과
function renderHourlyCards(hours) {
  const $wrap = $('#hourlyCards').empty();

  hours.forEach(function (h) {
    $('<div class="swiper-slide hour-card">')
      .append($('<div>').text(h.label))
      .append($('<div class="hour-temp">').text(h.temp.toFixed(0) + '℃'))
      .append($('<div class="hour-rain">').text('☔ ' + (h.rain || 0) + '%'))
      .appendTo($wrap);
  });

  // jQuery 확장: 카드가 하나씩 순서대로 나타남 (delay 체이닝)
  $wrap.find('.hour-card').hide().each(function (i) {
    $(this).delay(i * 40).fadeIn(200);
  });

  if (hourlySwiper) {
    hourlySwiper.update();
    hourlySwiper.slideTo(0);
  }
}

// 옷 구성 목록: 항목이 하나씩 나타나는 jQuery 효과
function renderItems(items) {
  const $list = $('#outfitList').empty();

  items.forEach(function (text, i) {
    $('<li>').text(text).hide().appendTo($list).delay(i * 120).fadeIn(200);
  });
}

// ===== 화면 로직 =====

$(function () {
  const $input = $('#cityInput');
  const $btn = $('#searchBtn');
  const $status = $('#status');
  const $result = $('#result');
  const $slider = $('#sensitivity');
  const $character = $('#character');

  let lastView = null;

  // 이미지 미리 불러오기: 룩을 바꿀 때 깜빡임 방지
  $.each(LOOK_IMAGES, function (key, src) {
    $('<img>').attr('src', src);
  });

  // Swiper 초기화 (한 번만)
  if (window.Swiper) {
    hourlySwiper = new Swiper('.hourly-swiper', {
      slidesPerView: 4,
      spaceBetween: 8,
    });
  }

  // 민감도 초기값 적용
  const initialLevel = loadSensitivity();
  $slider.val(initialLevel);
  $('#sensitivityLabel').text(SENS_LABELS[String(initialLevel)]);

  $slider.on('input change', function () {
    const level = Number(this.value);
    saveSensitivity(level);
    $('#sensitivityLabel').text(SENS_LABELS[String(level)]);
    if (lastView) render(lastView);
  });

  // jQuery 확장: 캐릭터를 클릭하면 좌우로 흔들림 (animate 체이닝)
  $character.on('click', function () {
    $(this)
      .animate({ left: '-=10px' }, 80)
      .animate({ left: '+=20px' }, 80)
      .animate({ left: '-=10px' }, 80);
  });

  $btn.on('click', search);
  $input.on('keydown', function (e) {
    if (e.key === 'Enter') search();
  });

  function search() {
    const city = $input.val().trim();

    if (!city) {
      $result.hide();
      setStatus('도시 이름을 입력해 주세요.', 'error');
      return;
    }

    setLoading(true);
    $result.hide();

    getCoordinates(city)
      .then(getWeather)
      .then(function (view) {
        lastView = view;
        render(view);
        setStatus('조회가 완료되었어요.', 'success');
      })
      .catch(function (err) {
        lastView = null;
        $('#outfitList').empty();
        setStatus(MESSAGES[err.code] || '알 수 없는 오류가 발생했어요.', 'error');
      })
      .finally(function () {
        setLoading(false);
      });
  }

  // 1단계: 도시 이름 → 좌표
  function getCoordinates(input) {
    const key = input.replace(/\s/g, '');
    const query = KO_TO_EN[key] || input;

    return searchPlace(query).then(function (place) {
      if (!place) throw makeError('NO_RESULT');
      return place;
    });
  }

  function searchPlace(name) {
    const url =
      'https://geocoding-api.open-meteo.com/v1/search' +
      '?count=1&language=ko&format=json&name=' + encodeURIComponent(name);

    return fetchJson(url).then(function (data) {
      if (!data.results || data.results.length === 0) return null;
      const p = data.results[0];
      return { name: p.name, lat: p.latitude, lon: p.longitude };
    });
  }

  // 2단계: 좌표 → 현재 날씨 + 시간별 예보
  function getWeather(place) {
    const url =
      'https://api.open-meteo.com/v1/forecast' +
      '?latitude=' + place.lat +
      '&longitude=' + place.lon +
      '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation' +
      '&hourly=temperature_2m,apparent_temperature,precipitation_probability' +
      '&forecast_days=2' +
      '&timezone=Asia%2FSeoul';

    return fetchJson(url).then(function (data) {
      return { place: place, current: data.current, hourly: data.hourly };
    });
  }

  function fetchJson(url) {
    return fetch(url)
      .then(function (res) {
        if (!res.ok) throw makeError('REQUEST_FAILED');
        return res.json();
      })
      .catch(function (err) {
        if (err.code) throw err;
        throw makeError('REQUEST_FAILED');
      });
  }

  function makeError(code) {
    const err = new Error(code);
    err.code = code;
    return err;
  }

  // 화면 표시: 현재 날씨, 추천, 캐릭터 이미지, 옷 구성, 시간별 예보
  function render(view) {
    const c = view.current;
    const level = loadSensitivity();
    const adjusted = c.apparent_temperature - level;
    const look = pickLook(adjusted);
    const rain = isRain(c.weather_code);

    $('#placeName').text(view.place.name);
    $('#temp').text(c.temperature_2m.toFixed(1) + '℃');
    $('#feels').text('체감 ' + c.apparent_temperature.toFixed(1) + '℃');
    $('#weather').text(WEATHER_TEXT[c.weather_code] || '알 수 없음');
    $('#wind').text(c.wind_speed_10m + ' km/h');
    $('#precip').text(c.precipitation + ' mm');

    $('#recommend').text(rain ? '추천: 우비' : '추천: ' + LOOK_LABELS[look]);
    $('#reason').text(
      rain
        ? '비가 오는 날씨라 우비를 추천했어요.'
        : level === 0
          ? '체감 ' + c.apparent_temperature.toFixed(1) + '℃ 기준으로 추천했어요.'
          : '체감 ' + c.apparent_temperature.toFixed(1) + '℃ → 민감도 보정 후 ' +
            adjusted.toFixed(1) + '℃ 기준으로 추천했어요.'
    );

    // 추천 박스 등장 효과 (css → show → animate 체이닝)
    $('.recommend-box').stop(true, true).css('opacity', 0).show().animate({ opacity: 1 }, 300);

    renderItems(rain ? RAIN_ITEMS.slice() : LOOK_ITEMS[look].slice());

    showLook(rain ? 'rain' : look);

    const hours = buildHours(view.hourly, c.time);
    renderHourlyCards(hours);
    renderChart(hours);

    $result.stop(true, true).fadeIn(200);
  }

  // 룩 이미지로 교체 (rain이면 우비 이미지), 우산 이미지는 더 이상 사용하지 않음
  function showLook(key) {
    const label = key === 'rain' ? '우비' : LOOK_LABELS[key];
    $character
      .removeClass('loading')
      .attr('src', LOOK_IMAGES[key])
      .attr('alt', label + ' 입은 캐릭터');
    $('#umbrella').removeClass('on');
  }

  function setStatus(msg, type) {
    $status.text(msg).attr('class', type || '');
  }

  function setLoading(on) {
    $btn.prop('disabled', on);
    if (on) {
      setStatus('날씨를 불러오는 중...', 'loading');
      $character.addClass('loading');
      $('#recommend').text('옷 고르는 중...');
    } else {
      $character.removeClass('loading');
    }
  }
});