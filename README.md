# ☕ Cafe Curator
“Life happens, coffee helps.” ☕
**Cafe Curator** is a cozy web app that helps you **discover, swipe, and save your favorite cafés nearby**.  
It uses the **OpenStreetMap Overpass API** to find cafés around your location, and shows them in beautiful, swipeable cards.  
You can also view them on a mini map and save your favorites for later.

---

## 🌟 Features

- 📍 **Find Cafés Near You** — Uses the browser’s Geolocation API  
- 🗺️ **Mini Map View** — Powered by [Leaflet.js](https://leafletjs.com/), showing café markers around you  
- 💾 **Save & View Later** — Store cafés locally with `localStorage`  
- 👆 **Swipe or Click** — Swipe right to save, left to skip (works with mouse & touch)  
- 🧭 **Distance Info** — Shows how far each café is from your current location  
- 🎨 **Warm & Cozy UI** — A soft, coffee-inspired theme with subtle animations and Playfair Display fonts  
- ⚡ **Offline Ready** — No server needed; everything runs in your browser  

---
cafe-curator/
│
├── index.html        # Main page
├── style.css         # Styling (warm coffee theme)
├── app.js            # Core JavaScript logic
└── README.md         # Project documentation

## 🛠️ Built With

| Technology | Purpose |
|-------------|----------|
| **HTML5** | App structure and layout |
| **CSS3** | Styling and animations |
| **JavaScript (ES6)** | App logic and API calls |
| **Leaflet.js** | Map and markers |
| **OpenStreetMap Overpass API** | Real café data |
| **Hammer.js** | Swipe gesture handling |


? How It Works ...

When you click “Find Cafes Near Me”, the app first uses your browser’s Geolocation API to get your current latitude and longitude. Those coordinates are then passed into a function that sends a request to the Overpass API, which pulls real café data from OpenStreetMap within a few kilometers of your location. Once that data is returned, another function processes it into a simple list of café names and coordinates, calculates their distances from you using the Haversine formula, and displays each café as an interactive card.

Each card shows the café’s name, its approximate distance, and two buttons — Skip and Save. You can either click these buttons or use swipe gestures (powered by Hammer.js) to move through the results. When you save a café, the app stores it locally in your browser using the LocalStorage API, so your favorites stay there even if you refresh the page. If you click “Show Saved Cafes”, another function reads those saved entries from local storage and neatly lists them for you.

Behind the scenes, a small Leaflet.js map displays markers for all the cafés found nearby. Your current position is shown as a blue dot, and each café has its own marker. Clicking on a marker highlights that café in the main card area. All of these parts — fetching, displaying, saving, and mapping — are tied together by short helper functions that handle errors, measure distance, and keep the interface feeling smooth and intuitive.
