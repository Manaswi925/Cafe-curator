// app.js - complete

// root element where cards/messages appear
const cardsEl = document.querySelector('.cards');

// small helper to show a single message
function showMessage(html) {
  cardsEl.innerHTML = `<div class="location-card"><p>${html}</p></div>`;
}

// ---- Overpass endpoints & fetch with retry ----
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.nextzen.org/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.openstreetmap.ru/api/interpreter'
];

async function fetchCafes(lat, lon, radiusMeters = 3000) {
  const query = `
[out:json][timeout:25];
(
  node["amenity"="cafe"](around:${radiusMeters},${lat},${lon});
  way["amenity"="cafe"](around:${radiusMeters},${lat},${lon});
  relation["amenity"="cafe"](around:${radiusMeters},${lat},${lon});
);
out center;`;

  const body = new URLSearchParams({ data: query }).toString();

  let lastErr = null;
  for (const ep of OVERPASS_ENDPOINTS) {
    // try each endpoint twice with a small backoff
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          body
        });
        if (!res.ok) throw new Error(`Overpass error ${res.status}`);
        const json = await res.json();
        return json.elements || [];
      } catch (e) {
        lastErr = e;
        await new Promise(r => setTimeout(r, 700));
      }
    }
  }
  throw lastErr || new Error('All Overpass endpoints failed');
}

// ---- small util to build address string from tags ----
function extractAddress(tags = {}) {
  const parts = [];
  if (tags['addr:housenumber']) parts.push(tags['addr:housenumber']);
  if (tags['addr:street']) parts.push(tags['addr:street']);
  if (tags['addr:city']) parts.push(tags['addr:city']);
  return parts.join(' ') || (tags['addr:full'] || '');
}

// ---- Mini Leaflet map for search origin + cafe markers ----
let miniMap = null;
let miniMarkers = null;

// Initialize the mini map once (safe to call multiple times)
function initMiniMap(defaultLat = 20.5937, defaultLon = 78.9629, defaultZoom = 5) {
  if (miniMap) return; // already created

  // create map
  miniMap = L.map('mini-map', { zoomControl: true, attributionControl: false }).setView([defaultLat, defaultLon], defaultZoom);

  // tiles
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(miniMap);

  // layer group for cafe markers
  miniMarkers = L.layerGroup().addTo(miniMap);
}

// Call this when you have origin coords and cafe list
// cafes: array of normalized cafes (same format you use in window.currentCafes)
function updateMiniMap(originLat, originLon, cafes = []) {
  // ensure map exists
  initMiniMap(originLat, originLon, 13);

  // center map on origin; choose zoom 14 for city-level, fallback to 13
  const zoomLevel = cafes.length ? 14 : 13;
  miniMap.setView([originLat, originLon], zoomLevel);

  // clear previous markers
  miniMarkers.clearLayers();

  // add a circle / marker for the origin
  const originMarker = L.circleMarker([originLat, originLon], {
    radius: 8, fillColor: '#86b7ff', color: '#6ae0b3', weight: 2, fillOpacity: 0.9
  }).bindTooltip('Search center', {permanent:false});
  miniMarkers.addLayer(originMarker);

  // add cafe markers
  cafes.forEach((c, idx) => {
    if (typeof c.lat !== 'number' || typeof c.lon !== 'number') return;
    const name = c.name || 'Cafe';
    const popupHtml = `
      <strong>${name}</strong><br/>
      ${(c.tags && (c.tags['addr:street'] || c.tags['addr:city'])) ? (c.tags['addr:street'] || '') + ' ' + (c.tags['addr:city'] || '') : ''}
      <div style="margin-top:6px;"><button data-idx="${idx}" class="mini-open-btn" style="padding:6px 8px;border-radius:8px;border:none;background:#86b7ff;color:#041428;cursor:pointer;">Open</button></div>
    `;
    const marker = L.marker([c.lat, c.lon]).bindPopup(popupHtml);
    marker.addTo(miniMarkers);

    // Attach click behavior: when popup opens, handle Open button clicks
    marker.on('popupopen', () => {
      // delegate the click to open card (use data-idx)
      const btn = document.querySelector('.mini-open-btn[data-idx="' + idx + '"]');
      if (btn) {
        btn.onclick = () => {
          // set deck index to the cafe and show it
          window.cafeIndex = idx;
          // ensure the deck uses the same currentCafes array ordering; if not, find by name/coords
          showNextCafe();
          // optionally pan mini map to this marker
          miniMap.setView([c.lat, c.lon], 16);
        };
      }
    });
  });
}

// ---- render cafés as a swipe deck (one at a time) ----
function renderCafes(elements, originLat, originLon) {
  if (!elements || !elements.length) {
    showMessage('No cafés found nearby (try increasing radius).');
    return;
  }

  // normalize elements into a simpler array for swiping
  window.currentCafes = elements.map((el) => {
    const tags = el.tags || {};
    let lat = el.lat, lon = el.lon;
    if ((!lat || !lon) && el.center) {
      lat = el.center.lat; lon = el.center.lon;
    }
    return { name: tags.name || 'Unnamed café', lat, lon, tags };
  });

  window.cafeIndex = 0;
  // store origin for distance calculations
  window._origin = { lat: originLat, lon: originLon };
  showNextCafe();
  // after setting window.currentCafes, window.cafeIndex, and window._origin:
  updateMiniMap(originLat, originLon, window.currentCafes);

}

function showNextCafe() {
  const cafes = window.currentCafes || [];
  const i = window.cafeIndex || 0;

  if (i >= cafes.length) {
    cardsEl.innerHTML = `<div class="message">That's all the cafés nearby 🎉</div>`;
    return;
  }

  const c = cafes[i];
  const addr = extractAddress(c.tags);
  const phone = c.tags.phone || c.tags['contact:phone'] || '';
  const website = c.tags.website || c.tags['contact:website'] || '';

  // compute distance if we have origin and coords
  let distStr = '';
  if (window._origin && c.lat && c.lon) {
    const toRad = v => v * Math.PI / 180;
    const R = 6371000; // metres
    const dLat = toRad(c.lat - window._origin.lat);
    const dLon = toRad(c.lon - window._origin.lon);
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(toRad(window._origin.lat)) * Math.cos(toRad(c.lat)) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const d = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const meters = R * d;
    distStr = ` · ${(meters/1000).toFixed(2)} km`;
  }

  // Render card + buttons
  cardsEl.innerHTML = `
    <div class="swipe-wrapper">
      <div class="location-card">
        <h3>${i + 1}. ${c.name}</h3>
        <p>${addr || 'No address'}${distStr}</p>
        ${phone ? `<p>☎ ${phone}</p>` : ''}
        ${website ? `<p><a href="${website}" target="_blank" rel="noopener">Website</a></p>` : ''}
      </div>
    </div>
    <div class="swipe-buttons"></div>
  `;

  const wrapper = document.querySelector('.swipe-wrapper');
  const card = document.querySelector('.location-card');
  const buttonsContainer = document.querySelector('.swipe-buttons');

  // Add desktop buttons (styled by CSS)
  buttonsContainer.innerHTML = `
    <button id="skipBtn">👈 Skip</button>
    <button id="saveBtn">👉 Save</button>
  `;

  document.getElementById('skipBtn').onclick = () => {
    // small exit animation then move on
    card.style.transition = 'transform 300ms cubic-bezier(.2,.9,.2,1), opacity 250ms';
    card.style.transform = 'translateX(-120%) rotate(-12deg)';
    card.style.opacity = '0';
    setTimeout(()=> { window.cafeIndex++; showNextCafe(); }, 300);
  };
  document.getElementById('saveBtn').onclick = () => {
    saveCafe(c);
    card.style.transition = 'transform 300ms cubic-bezier(.2,.9,.2,1), opacity 250ms';
    card.style.transform = 'translateX(120%) rotate(12deg)';
    card.style.opacity = '0';
    setTimeout(()=> { window.cafeIndex++; showNextCafe(); }, 300);
  };

  // Hammer-based drag & swipe handling
  const hammer = new Hammer(wrapper);
  hammer.get('pan').set({ direction: Hammer.DIRECTION_HORIZONTAL, threshold: 6 });
  hammer.get('swipe').set({ direction: Hammer.DIRECTION_HORIZONTAL });

  // keep track of current transforms while dragging
  let lastX = 0;
  hammer.on('pan', (ev) => {
    lastX = ev.deltaX;
    const rot = Math.max(-15, Math.min(15, ev.deltaX / 12)); // rotate a bit
    card.style.transition = 'transform 0s';
    card.style.transform = `translateX(${ev.deltaX}px) rotate(${rot}deg)`;
  });

  hammer.on('panend', (ev) => {
    const threshold = 120;           // px required to force a swipe
    const velocityThreshold = 0.35;  // or fast flick
    const absX = Math.abs(ev.deltaX);

    // decide if it's a save (right) or skip (left)
    if (absX > threshold || Math.abs(ev.velocityX) > velocityThreshold) {
      const toRight = ev.deltaX > 0;
      const finishX = (toRight ? window.innerWidth : -window.innerWidth) * 1.1;
      const rot = toRight ? 18 : -18;
      card.style.transition = 'transform 350ms cubic-bezier(.2,.9,.2,1), opacity 300ms';
      card.style.transform = `translateX(${finishX}px) rotate(${rot}deg)`;
      card.style.opacity = '0';
      // if right -> save
      if (toRight) saveCafe(c);
      setTimeout(()=> {
        window.cafeIndex++;
        showNextCafe();
      }, 360);
    } else {
      // return to center
      card.style.transition = 'transform 300ms cubic-bezier(.2,.9,.2,1)';
      card.style.transform = 'translateX(0px) rotate(0deg)';
    }
  });

  // Also listen to swipe events just in case
  hammer.on('swipeleft', () => {
    card.style.transition = 'transform 300ms cubic-bezier(.2,.9,.2,1), opacity 250ms';
    card.style.transform = 'translateX(-120%) rotate(-12deg)';
    card.style.opacity = '0';
    setTimeout(()=> { window.cafeIndex++; showNextCafe(); }, 300);
  });
  hammer.on('swiperight', () => {
    saveCafe(c);
    card.style.transition = 'transform 300ms cubic-bezier(.2,.9,.2,1), opacity 250ms';
    card.style.transform = 'translateX(120%) rotate(12deg)';
    card.style.opacity = '0';
    setTimeout(()=> { window.cafeIndex++; showNextCafe(); }, 300);
  });
}


// ---- saving to localStorage ----
function saveCafe(cafe) {
  const saved = JSON.parse(localStorage.getItem('savedCafes') || '[]');
  // avoid saving duplicates (simple check by name + coords)
  const exists = saved.find(s => s.name === cafe.name && s.lat === cafe.lat && s.lon === cafe.lon);
  if (!exists) {
    saved.push(cafe);
    localStorage.setItem('savedCafes', JSON.stringify(saved));
  }
}

// ---- show saved cafés ----
window.showSaved = function () {
  try {
    const saved = JSON.parse(localStorage.getItem('savedCafes') || '[]');
    if (!saved.length) {
      showMessage('No saved cafés yet.');
      return;
    }

    // helper to compute distance (meters) between two lat/lon points
    const metersBetween = (lat1, lon1, lat2, lon2) => {
      if (![lat1,lon1,lat2,lon2].every(v => typeof v === 'number')) return null;
      const toRad = v => v * Math.PI / 180;
      const R = 6371000;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
                Math.sin(dLon/2) * Math.sin(dLon/2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
      return R * c;
    };

    const html = saved.map((c, i) => {
      let distStr = '';
      if (window._origin && typeof c.lat === 'number' && typeof c.lon === 'number') {
        const m = metersBetween(window._origin.lat, window._origin.lon, c.lat, c.lon);
        if (m !== null) distStr = ` · ${(m/1000).toFixed(2)} km`;
      }
      return `
        <div class="location-card">
          <h3>${i + 1}. ${c.name}</h3>
          <p>${distStr}</p>
        </div>
      `;
    }).join('');
    cardsEl.innerHTML = html;
  } catch (e) {
    console.error('showSaved error:', e);
    showMessage('Could not load saved cafés.');
  }
};


// ---- Geolocation flow ----
async function getLocation() {
  if (!('geolocation' in navigator)) {
    showMessage('Geolocation not supported by your browser.');
    return;
  }

  showMessage('Getting your location… (allow permission)');

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const { latitude, longitude } = pos.coords;
      showMessage('Location found — fetching cafés…');

      try {
        const cafes = await fetchCafes(latitude, longitude, 3000); // default 3 km
        renderCafes(cafes, latitude, longitude);
      } catch (err) {
        console.error(err);
        showMessage('Error fetching cafés: ' + (err.message || err));
      }
    },
    (err) => {
      showMessage('Location error: ' + err.message);
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
  );
}

// expose getLocation for the inline onclick in index.html
window.getLocation = getLocation;
