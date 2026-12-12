// =====================================================
// WEATHER DASHBOARD - script.js
// Data: Open-Meteo (free, no API key). Map: Leaflet.
// =====================================================

// ---------- 1. STATE: the data the app remembers ----------
var state = {
  unit: 'C', // 'C' or 'F'
  range: 'week', // 'today', 'tomorrow' or 'week'
  selectedDay: 0, // 0 = today, 1 = tomorrow ...
  chart: 'forecast', // 'forecast' (rain) or 'air' (air quality)
  place: {
    name: 'Sulaymaniyah',
    country: 'iraq',
    lat: 35.57,
    lon: 46.29,
  },
  weather: null, // forecast data from Open-Meteo
  air: null, // air quality data from Open-Meteo
};

// Cities used in the sidebar and as markers on the map
var bigCities = [
  { name: 'Sulaymaniyah', country: 'iraq', lat: 35.57, lon: 46.29 },
  { name: 'California', country: 'US', lat: 36.78, lon: -119.42 },
  { name: 'Beijing', country: 'China', lat: 39.9, lon: 116.41 },
  { name: 'Jerusalem', country: 'Israel', lat: 31.77, lon: 35.22 },
  { name: 'London', country: 'UK', lat: 51.51, lon: -0.13 },
  { name: 'Tokyo', country: 'Japan', lat: 35.68, lon: 139.69 },
  { name: 'Sydney', country: 'Australia', lat: -33.87, lon: 151.21 },
  { name: 'New York', country: 'US', lat: 40.71, lon: -74.0 },
  { name: 'Cairo', country: 'Egypt', lat: 30.04, lon: 31.24 },
  { name: 'Rio de Janeiro', country: 'Brazil', lat: -22.9, lon: -43.17 },
];
var bigCitiesData = []; // filled with live weather later
var showAllCities = false;

// Shortcut to find an element by its id
function $(id) {
  return document.getElementById(id);
}

// ---------- 2. SMALL HELPER FUNCTIONS ----------

// Turn an Open-Meteo weather code into an emoji icon and a text
function getWeatherInfo(code, isNight) {
  if (code === 0)
    return isNight
      ? { icon: '🌙', text: 'Clear' }
      : { icon: '☀️', text: 'Sunny' };
  if (code === 1)
    return isNight
      ? { icon: '🌙', text: 'Mostly clear' }
      : { icon: '🌤️', text: 'Mostly Sunny' };
  if (code === 2) return { icon: '⛅', text: 'Partly cloudy' };
  if (code === 3) return { icon: '☁️', text: 'Cloudy' };
  if (code === 45 || code === 48) return { icon: '🌫️', text: 'Foggy' };
  if (code >= 51 && code <= 57) return { icon: '🌦️', text: 'Drizzle' };
  if (code >= 61 && code <= 67) return { icon: '🌧️', text: 'Rainy' };
  if (code >= 71 && code <= 77) return { icon: '🌨️', text: 'Snowy' };
  if (code >= 80 && code <= 82) return { icon: '🌦️', text: 'Showers' };
  if (code === 85 || code === 86) return { icon: '🌨️', text: 'Snow showers' };
  if (code >= 95) return { icon: '⛈️', text: 'Thunderstorm' };
  return { icon: '🌡️', text: 'Unknown' };
}

// Convert Celsius to the chosen unit and add the ° sign
function formatTemp(celsius) {
  if (state.unit === 'F') celsius = (celsius * 9) / 5 + 32;
  return Math.round(celsius) + '°';
}

// Wind: km/h or mph
function formatWind(kmh) {
  if (state.unit === 'F') return Math.round(kmh * 0.621) + ' mph';
  return Math.round(kmh) + ' km/h';
}

// "2026-11-19" -> "Thu"
function getDayName(dateText, index) {
  if (index === 0) return 'Today';
  var date = new Date(dateText + 'T12:00:00');
  return date.toLocaleDateString('en-US', { weekday: 'short' });
}

// "2026-11-19T06:02" -> "6:02 AM"
function formatClock(isoText) {
  var date = new Date(isoText);
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

// Download JSON from a web address (throws an error if it fails)
async function getJson(url) {
  var response = await fetch(url);
  if (!response.ok) throw new Error('Network error');
  return await response.json();
}

// ---------- 3. LOADING + MESSAGES ----------
function showLoader(isLoading) {
  $('loader').classList.toggle('show', isLoading);
}

var toastTimer;
function showToast(message, type) {
  var toast = $('toast');
  toast.textContent = message;
  toast.className = 'toast show ' + (type || '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    toast.classList.remove('show');
  }, 3500);
}

// ---------- 4. GETTING DATA ----------

// Load weather + air quality for a place, then redraw everything
async function loadWeather(place) {
  showLoader(true);
  try {
    var weatherUrl =
      'https://api.open-meteo.com/v1/forecast?latitude=' +
      place.lat +
      '&longitude=' +
      place.lon +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure,is_day' +
      '&hourly=precipitation_probability' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,wind_speed_10m_max,precipitation_probability_max' +
      '&timezone=auto&forecast_days=7';
    state.weather = await getJson(weatherUrl);
    state.place = place;
    state.selectedDay = 0;

    // Air quality is a bonus: if it fails we still show the weather
    try {
      var airUrl =
        'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' +
        place.lat +
        '&longitude=' +
        place.lon +
        '&hourly=us_aqi&timezone=auto&forecast_days=7';
      state.air = await getJson(airUrl);
    } catch (e) {
      state.air = null;
    }

    drawAll();
    map.setView([place.lat, place.lon], 4);
    updateMarkers();
  } catch (error) {
    showToast('Could not load weather. Check your internet and try again.');
  }
  showLoader(false);
}

// Search a city name with the Open-Meteo geocoding API
async function searchCity(name) {
  if (!name.trim()) {
    showToast('Please type a city name.');
    return;
  }
  showLoader(true);
  try {
    var data = await getJson(
      'https://geocoding-api.open-meteo.com/v1/search?count=1&name=' +
        encodeURIComponent(name),
    );
    if (!data.results) {
      showLoader(false);
      showToast('City "' + name + '" was not found. Check the spelling.');
      return;
    }
    var found = data.results[0];
    await loadWeather({
      name: found.name,
      country: found.country || '',
      lat: found.latitude,
      lon: found.longitude,
    });
  } catch (error) {
    showLoader(false);
    showToast('Search failed. Please try again.');
  }
}

// Load the current weather of all big cities in ONE request
async function loadBigCities() {
  var lats = bigCities
    .map(function (c) {
      return c.lat;
    })
    .join(',');
  var lons = bigCities
    .map(function (c) {
      return c.lon;
    })
    .join(',');
  try {
    var data = await getJson(
      'https://api.open-meteo.com/v1/forecast?latitude=' +
        lats +
        '&longitude=' +
        lons +
        '&current=temperature_2m,weather_code&timezone=auto',
    );
    bigCitiesData = bigCities.map(function (city, i) {
      return {
        city: city,
        celsius: data[i].current.temperature_2m,
        code: data[i].current.weather_code,
      };
    });
    drawCities();
    updateMarkers();
  } catch (error) {
    $('cities').innerHTML = '<p>Could not load cities.</p>';
  }
}

// ---------- 5. DRAWING THE PAGE ----------
function drawAll() {
  drawHeader();
  drawForecast();
  drawChart();
  drawNotifications();
}

function drawHeader() {
  var p = state.place;
  $('locationText').innerHTML =
    '📍 <b style="font-weight:500">' +
    p.name +
    '</b>' +
    (p.country ? ', ' + p.country : '');
}

// Forecast cards (the selected one is big and light blue)
function drawForecast() {
  var w = state.weather;
  var d = w.daily;
  var html = '';

  // Decide which days to show for the active tab
  var first = 0,
    last = 6;
  if (state.range === 'today') {
    first = 0;
    last = 0;
  }
  if (state.range === 'tomorrow') {
    first = 1;
    last = 1;
  }
  if (state.selectedDay < first || state.selectedDay > last)
    state.selectedDay = first;

  for (var i = first; i <= last; i++) {
    var info = getWeatherInfo(d.weather_code[i]);

    if (i === state.selectedDay) {
      var isToday = i === 0;
      var current = w.current;
      var night = current.is_day === 0;
      if (isToday) info = getWeatherInfo(current.weather_code, night);
      var bigTemp = isToday ? current.temperature_2m : d.temperature_2m_max[i];
      var time = new Date().toLocaleTimeString('en-US', {
        timeZone: w.timezone,
        hour: 'numeric',
        minute: '2-digit',
      });
      var dayTitle = new Date(d.time[i] + 'T12:00:00').toLocaleDateString(
        'en-US',
        { weekday: 'long' },
      );

      // Today shows live values, other days show forecast values
      var details = isToday
        ? 'Real Feel: <b>' +
          formatTemp(current.apparent_temperature) +
          '</b><br>' +
          'Wind: <b>' +
          formatWind(current.wind_speed_10m) +
          '</b><br>' +
          'Pressure: <b>' +
          Math.round(current.surface_pressure) +
          ' hPa</b><br>' +
          'Humidity: <b>' +
          current.relative_humidity_2m +
          '%</b><br>'
        : 'Low: <b>' +
          formatTemp(d.temperature_2m_min[i]) +
          '</b><br>' +
          'Wind: <b>' +
          formatWind(d.wind_speed_10m_max[i]) +
          '</b><br>' +
          'Rain chance: <b>' +
          d.precipitation_probability_max[i] +
          '%</b><br>' +
          info.text +
          '<br>';
      details +=
        'UV index: <b>' +
        Math.round(d.uv_index_max[i]) +
        '</b><br>' +
        'Sunrise: <b>' +
        formatClock(d.sunrise[i]) +
        '</b><br>' +
        'Sunset: <b>' +
        formatClock(d.sunset[i]) +
        '</b>';

      html +=
        '<div class="card selected" data-day="' +
        i +
        '">' +
        '<div class="top"><span>' +
        dayTitle +
        '</span><span>' +
        (isToday ? time : info.text) +
        '</span></div>' +
        '<div class="main"><span class="temp">' +
        formatTemp(bigTemp) +
        '</span><span class="icon">' +
        info.icon +
        '</span></div>' +
        '<div class="details">' +
        details +
        '</div></div>';
    } else {
      html +=
        '<div class="card" data-day="' +
        i +
        '" style="animation-delay:' +
        i * 0.05 +
        's">' +
        '<div class="day">' +
        getDayName(d.time[i], 1) +
        '</div>' +
        '<div class="icon">' +
        info.icon +
        '</div>' +
        '<div class="temp">' +
        formatTemp(d.temperature_2m_max[i]) +
        '</div></div>';
    }
  }
  $('forecastCards').innerHTML = html;

  // Clicking a card selects that day
  var cards = document.querySelectorAll('.card');
  cards.forEach(function (card) {
    card.addEventListener('click', function () {
      state.selectedDay = Number(card.dataset.day);
      drawForecast();
      drawChart();
    });
  });
}

// Bar chart: hourly rain chance or air quality for hours 10AM - 3PM
function drawChart() {
  var hours = [10, 11, 12, 13, 14, 15];
  var labels = ['10AM', '11AM', '12AM', '01PM', '02PM', '03PM'];
  var useAir = state.chart === 'air';
  var source = useAir ? state.air : state.weather;
  $('chartTitle').textContent = useAir
    ? 'Air quality (US AQI)'
    : 'Chance of rain';

  if (!source) {
    $('bars').innerHTML = '<p>No data available.</p>';
    return;
  }
  var list = useAir
    ? source.hourly.us_aqi
    : source.hourly.precipitation_probability;
  var html = '';
  hours.forEach(function (hour, i) {
    var value = list[state.selectedDay * 24 + hour] || 0;
    var percent = useAir ? Math.min((value / 200) * 100, 100) : value; // AQI 200 = full bar
    html +=
      '<div class="bar-col" title="' +
      value +
      (useAir ? ' AQI' : '%') +
      '">' +
      '<div class="bar-track"><div class="bar-fill" data-h="' +
      percent +
      '"></div></div>' +
      '<small>' +
      labels[i] +
      '</small></div>';
  });
  $('bars').innerHTML = html;

  // Small delay so the bars grow with a smooth animation
  setTimeout(function () {
    document.querySelectorAll('.bar-fill').forEach(function (bar) {
      bar.style.height = bar.dataset.h + '%';
    });
  }, 50);
}

// Sidebar city cards
function drawCities() {
  var html = '';
  bigCitiesData.forEach(function (item, index) {
    var info = getWeatherInfo(item.code);
    html +=
      '<div class="city" data-index="' +
      index +
      '"><div><small>' +
      item.city.country +
      '</small>' +
      '<div class="name">' +
      item.city.name +
      '</div><small>' +
      info.text +
      '</small></div>' +
      '<div><div class="icon">' +
      info.icon +
      '</div><div class="t">' +
      formatTemp(item.celsius) +
      '</div></div></div>';
  });
  $('cities').innerHTML = html;
  $('cities').classList.toggle('collapsed', !showAllCities);
  document.querySelectorAll('.city').forEach(function (card) {
    card.addEventListener('click', function () {
      var city = bigCitiesData[card.dataset.index].city;
      loadWeather({
        name: city.name,
        country: city.country,
        lat: city.lat,
        lon: city.lon,
      });
    });
  });
}

// Bell icon: show the highest rain chance today
function drawNotifications() {
  var rain = state.weather.hourly.precipitation_probability.slice(0, 24);
  var max = Math.max.apply(null, rain);
  state.alertText =
    max >= 50
      ? '🌧️ Rain likely today in ' +
        state.place.name +
        ' (up to ' +
        max +
        '%). Take an umbrella.'
      : '✅ No heavy rain expected today in ' +
        state.place.name +
        ' (max ' +
        max +
        '%).';
  $('bellDot').classList.remove('hidden');
}

// ---------- 6. THE MAP (Leaflet) ----------
var map = L.map('map', {
  zoomControl: false,
  attributionControl: false,
  worldCopyJump: true,
}).setView([30, 20], 2);

// Three map styles. The layers button switches between them.
var tileUrls = [
  'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
];
var layerIndex = 0;
var tileLayer = L.tileLayer(tileUrls[0], { maxZoom: 10, minZoom: 2 }).addTo(
  map,
);
var markerGroup = L.layerGroup().addTo(map);

// Put one weather marker on the map
function addMarker(lat, lon, icon, isCurrent, onClick) {
  var marker = L.marker([lat, lon], {
    icon: L.divIcon({
      className: '',
      html:
        '<div class="marker' +
        (isCurrent ? ' current' : '') +
        '">' +
        icon +
        '</div>',
      iconSize: [40, 40],
    }),
  });
  marker.on('click', onClick);
  marker.addTo(markerGroup);
}

function updateMarkers() {
  markerGroup.clearLayers();
  bigCitiesData.forEach(function (item) {
    addMarker(
      item.city.lat,
      item.city.lon,
      getWeatherInfo(item.code).icon,
      false,
      function () {
        loadWeather({
          name: item.city.name,
          country: item.city.country,
          lat: item.city.lat,
          lon: item.city.lon,
        });
      },
    );
  });
  if (state.weather) {
    var now = getWeatherInfo(
      state.weather.current.weather_code,
      state.weather.current.is_day === 0,
    );
    addMarker(state.place.lat, state.place.lon, now.icon, true, function () {});
  }
}

// Keep the map in sync whenever its box changes size (rotating the phone,
// crossing a responsive breakpoint, or pressing "View wide")
if (window.ResizeObserver) {
  new ResizeObserver(function () {
    map.invalidateSize();
  }).observe(document.getElementById('mapBox'));
}

// Clicking an empty spot on the map loads weather for that spot
map.on('click', function (event) {
  var lat = Math.round(event.latlng.lat * 100) / 100;
  var lon = Math.round((((event.latlng.lng + 540) % 360) - 180) * 100) / 100;
  loadWeather({
    name: 'Pin ' + lat + ', ' + lon,
    country: '',
    lat: lat,
    lon: lon,
  });
});

// ---------- 7. BUTTONS ----------
$('searchForm').addEventListener('submit', function (event) {
  event.preventDefault(); // stop the page from reloading
  searchCity($('searchInput').value);
});

// °C / °F: we only redraw, because we store everything in Celsius
$('unitBtn').addEventListener('click', function () {
  state.unit = state.unit === 'C' ? 'F' : 'C';
  $('unitBtn').textContent = '°' + state.unit;
  if (state.weather) {
    drawForecast();
  }
  drawCities();
});

function setTheme(mode) {
  document.body.classList.toggle('light', mode === 'light');
  $('lightBtn').classList.toggle('active', mode === 'light');
  $('darkBtn').classList.toggle('active', mode === 'dark');
  tileLayer.setUrl(
    mode === 'light' && layerIndex === 0 ? tileUrls[1] : tileUrls[layerIndex],
  );
}
$('lightBtn').addEventListener('click', function () {
  setTheme('light');
});
$('darkBtn').addEventListener('click', function () {
  setTheme('dark');
});

// Today / Tomorrow / Next 7 days
$('rangeTabs').addEventListener('click', function (event) {
  var button = event.target.closest('button');
  if (!button || !state.weather) return;
  state.range = button.dataset.range;
  document.querySelectorAll('#rangeTabs button').forEach(function (b) {
    b.classList.toggle('active', b === button);
  });
  drawForecast();
  drawChart();
});

// Forecast / Air quality
$('chartTabs').addEventListener('click', function (event) {
  var button = event.target.closest('button');
  if (!button) return;
  state.chart = button.dataset.chart;
  document.querySelectorAll('#chartTabs button').forEach(function (b) {
    b.classList.toggle('active', b === button);
  });
  if (state.chart === 'air' && !state.air)
    showToast('Air quality data is not available for this place.');
  if (state.weather) drawChart();
});

$('bellBtn').addEventListener('click', function () {
  showToast(state.alertText || 'No alerts yet.', 'info');
  $('bellDot').classList.add('hidden');
});
$('menuBtn').addEventListener('click', function () {
  $('mapBox').scrollIntoView({ behavior: 'smooth' });
});
$('showAllBtn').addEventListener('click', function () {
  showAllCities = !showAllCities;
  $('showAllBtn').textContent = showAllCities ? 'Show Less ›' : 'Show All ›';
  $('cities').style.maxHeight = showAllCities ? 'none' : '';
  drawCities();
});

// Map buttons
$('zoomIn').addEventListener('click', function () {
  map.zoomIn();
});
$('zoomOut').addEventListener('click', function () {
  map.zoomOut();
});
$('resetBtn').addEventListener('click', function () {
  map.setView([30, 20], 2);
});
$('startBtn').addEventListener('click', function () {
  $('introCard').classList.add('hide');
});
$('viewWideBtn').addEventListener('click', function () {
  var box = $('mapBox');
  box.classList.toggle('wide');
  setTimeout(function () {
    map.invalidateSize();
  }, 450); // tell Leaflet the size changed
});
$('layersBtn').addEventListener('click', function () {
  layerIndex = (layerIndex + 1) % tileUrls.length;
  tileLayer.setUrl(tileUrls[layerIndex]);
  showToast(['Dark map', 'Light map', 'Satellite map'][layerIndex], 'info');
});
$('locateBtn').addEventListener('click', function () {
  if (!navigator.geolocation) {
    showToast('Your browser does not support location.');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    function (pos) {
      loadWeather({
        name: 'My location',
        country: '',
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
      });
    },
    function () {
      showToast('Location permission was denied.');
    },
  );
});

// ---------- 8. START THE APP ----------
loadWeather(state.place);
loadBigCities();
setInterval(function () {
  if (state.weather) drawForecast();
}, 60000); // keep the clock fresh
