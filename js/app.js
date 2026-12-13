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

// 보정된 체감온도 기준 옷차림 (기준 온도 내림차순)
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

// ===== 추천 로직 (순수 함수) =====

// 보정된 체감온도로 룩 키 선택
function pickLook(temp) {
  return LOOKS.find(function (item) { return temp >= item[0]; })[1];
}

// 비·눈·뇌우 코드인지 확인 (우산 표시용)
function isRain(code) {
  return (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95 && code <= 99);
}

// 저장된 민감도 읽기 (깨졌거나 범위 밖이면 0)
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

// ===== 화면 로직 =====

$(function () {
  const $input = $('#cityInput');
  const $btn = $('#searchBtn');
  const $status = $('#status');
  const $result = $('#result');
  const $slider = $('#sensitivity');

  let lastView = null; // 마지막 날씨 데이터 (민감도 변경 시 재요청 없이 재계산)

  // 민감도 초기값 적용
  const initialLevel = loadSensitivity();
  $slider.val(initialLevel);
  $('#sensitivityLabel').text(SENS_LABELS[String(initialLevel)]);

  // 민감도 변경: 저장 후 추천만 다시 계산
  $slider.on('input change', function () {
    const level = Number(this.value);
    saveSensitivity(level);
    $('#sensitivityLabel').text(SENS_LABELS[String(level)]);
    if (lastView) render(lastView);
  });

  $btn.on('click', search);
  $input.on('keydown', function (e) {
    if (e.key === 'Enter') search();
  });

  function search() {
    const city = $input.val().trim();

    // 입력 오류: 빈 검색어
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
        $('.outfit').removeClass('on');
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

  // 지오코딩 API 한 번 호출 (결과가 없으면 null)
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

  // 2단계: 좌표 → 날씨
  function getWeather(place) {
    const url =
      'https://api.open-meteo.com/v1/forecast' +
      '?latitude=' + place.lat +
      '&longitude=' + place.lon +
      '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation' +
      '&timezone=Asia%2FSeoul';

    return fetchJson(url).then(function (data) {
      return { place: place, current: data.current };
    });
  }

  // 공통 요청 함수: 실패 시 에러 코드를 붙여서 던짐
  function fetchJson(url) {
    return fetch(url)
      .then(function (res) {
        if (!res.ok) throw makeError('REQUEST_FAILED');
        return res.json();
      })
      .catch(function (err) {
        if (err.code) throw err;
        throw makeError('REQUEST_FAILED'); // 네트워크 오류 등
      });
  }

  function makeError(code) {
    const err = new Error(code);
    err.code = code;
    return err;
  }

  // 화면 표시: 날씨 + 추천 + 캐릭터
  function render(view) {
    const c = view.current;
    const level = loadSensitivity();
    const adjusted = c.apparent_temperature - level; // 민감도 보정
    const look = pickLook(adjusted);

    $('#placeName').text(view.place.name);
    $('#temp').text(c.temperature_2m.toFixed(1) + '℃');
    $('#feels').text('체감 ' + c.apparent_temperature.toFixed(1) + '℃');
    $('#weather').text(WEATHER_TEXT[c.weather_code] || '알 수 없음');
    $('#wind').text(c.wind_speed_10m + ' km/h');
    $('#precip').text(c.precipitation + ' mm');

    $('#recommend').text('추천: ' + LOOK_LABELS[look]);
    $('#reason').text(
      level === 0
        ? '체감 ' + c.apparent_temperature.toFixed(1) + '℃ 기준으로 추천했어요.'
        : '체감 ' + c.apparent_temperature.toFixed(1) + '℃ → 민감도 보정 후 ' +
          adjusted.toFixed(1) + '℃ 기준으로 추천했어요.'
    );

    showLook(look, isRain(c.weather_code));
    $result.stop(true, true).fadeIn(200);
  }

  // 캐릭터 옷과 소품 갱신
  function showLook(key, rain) {
    $('#character').removeClass('loading');
    $('.outfit').removeClass('on');
    $('.outfit[data-outfit="' + key + '"]').addClass('on');
    $('#umbrella').toggleClass('on', rain);
  }

  function setStatus(msg, type) {
    $status.text(msg).attr('class', type || '');
  }

  function setLoading(on) {
    $btn.prop('disabled', on);
    if (on) {
      setStatus('날씨를 불러오는 중...', 'loading');
      $('#character').addClass('loading');
      $('#recommend').text('옷 고르는 중...');
    } else {
      $('#character').removeClass('loading');
    }
  }
});