import { useEffect, useRef, useState, useMemo } from "react";
import L from "leaflet";
import {
  Wifi,
  Search,
  MapPin,
  Map as MapIcon,
  List,
  Heart,
  Navigation,
  X,
  ChevronRight,
  Info,
  Maximize,
  Compass,
  AlertCircle
} from "lucide-react";
import { WifiPoint, WifiCategory } from "./types";

// Haversine distance calculation in kilometers
function getDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default function App() {
  const [points, setPoints] = useState<WifiPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<string>("");

  // Filtering states
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<WifiCategory | "All">("All");
  const [selectedDistrict, setSelectedDistrict] = useState<string>("All");
  const [favorites, setFavorites] = useState<string[]>(() => {
    const saved = localStorage.getItem("wizmirnet_favs");
    return saved ? JSON.parse(saved) : [];
  });
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationLoading, setLocationLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"all" | "favorites">("all");

  // Mobile layout navigation: true = Map, false = List
  const [showMobileMap, setShowMobileMap] = useState<boolean>(false);

  // Map reference
  const mapRef = useRef<L.Map | null>(null);
  const markerClusterRef = useRef<{ [key: string]: L.Marker }>({});
  const userLocMarkerRef = useRef<L.Marker | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<(WifiPoint & { distance?: number | null }) | null>(null);

  // Fetch points from our Express API on mount
  useEffect(() => {
    fetch("/api/wifi-points")
      .then((res) => {
        if (!res.ok) throw new Error("Ağ hatası oluştu.");
        return res.json();
      })
      .then((resData) => {
        setPoints(resData.data || []);
        setDataSource(resData.source);
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setError("Wi-Fi noktaları yüklenirken bir hata oluştu. Lütfen tekrar deneyin.");
        setLoading(false);
      });
  }, []);

  // Sync favorites with localStorage
  useEffect(() => {
    localStorage.setItem("wizmirnet_favs", JSON.stringify(favorites));
  }, [favorites]);

  // Filter list results
  const processedPoints = useMemo(() => {
    const list = points
      .map((pt) => {
        // Calculate distance if GPS exists
        const distance = userLocation
          ? getDistance(userLocation.lat, userLocation.lng, pt.enlem, pt.boylam)
          : null;
        return { ...pt, distance };
      })
      .filter((pt) => {
        const matchQuery =
          pt.adi.toLowerCase().includes(searchQuery.toLowerCase()) ||
          pt.mahalle.toLowerCase().includes(searchQuery.toLowerCase()) ||
          pt.ilce.toLowerCase().includes(searchQuery.toLowerCase());
        const matchCat = selectedCategory === "All" || pt.kategori === selectedCategory;
        const matchDist = selectedDistrict === "All" || pt.ilce === selectedDistrict;
        const matchFav = activeTab === "all" || favorites.includes(pt.id);

        return matchQuery && matchCat && matchDist && matchFav;
      });

    // Sort: If GPS userLocation is active, sort by nearest. Otherwise, default alphabetical
    if (userLocation) {
      list.sort((a, b) => (a.distance || 0) - (b.distance || 0));
    } else {
      list.sort((a, b) => a.adi.localeCompare(b.adi));
    }
    return list;
  }, [points, userLocation, searchQuery, selectedCategory, selectedDistrict, activeTab, favorites]);

  // Handle Map Initialization
  useEffect(() => {
    if (loading || points.length === 0) return;

    // Default center on Izmir Konak Square
    const defaultCenter: [number, number] = [38.4189, 27.1287];

    // Initialize Leaflet Map only once
    if (!mapRef.current) {
      const map = L.map("wifi-map", {
        zoomControl: false // Custom placement later
      }).setView(defaultCenter, 11);

      // Sophisticated Dark CartoDB basemap
      L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: "abcd",
        maxZoom: 20
      }).addTo(map);

      // Push custom zoom controllers back in upper right
      L.control.zoom({
        position: "topright"
      }).addTo(map);

      mapRef.current = map;
    }

    const map = mapRef.current;

    // Helper to generate premium styled SVG markers
    const createCustomIcon = (point: WifiPoint) => {
      let iconColor = "#00f2ff"; // default cyan
      
      switch (point.kategori) {
        case WifiCategory.AKTARMA:
          iconColor = "#f59e0b"; // amber
          break;
        case WifiCategory.METRO:
          iconColor = "#6366f1"; // indigo
          break;
        case WifiCategory.PARK:
          iconColor = "#10b981"; // emerald
          break;
        case WifiCategory.SAHIL:
          iconColor = "#00f2ff"; // cyan
          break;
        case WifiCategory.KULTUR:
          iconColor = "#a855f7"; // purple
          break;
        case WifiCategory.SOSYAL:
          iconColor = "#f43f5e"; // rose
          break;
      }

      return L.divIcon({
        html: `
          <div class="relative flex items-center justify-center w-5 h-5 rounded-full bg-[#111111] border border-white/20 shadow-md transition-all duration-300 hover:scale-125" style="box-shadow: 0 0 8px ${iconColor}60">
            <div class="absolute w-2 h-2 rounded-full" style="background-color: ${iconColor}; filter: drop-shadow(0 0 3px ${iconColor})"></div>
            <div class="absolute -inset-0.5 rounded-full border border-white/5 pointer-events-none"></div>
          </div>
        `,
        className: "custom-leaflet-marker",
        iconSize: [20, 20],
        iconAnchor: [10, 10],
        popupAnchor: [0, -10]
      });
    };

    // Clean up existing markers to avoid overlays
    Object.values(markerClusterRef.current).forEach((marker) => {
      map.removeLayer(marker);
    });
    markerClusterRef.current = {};

    // Draw filtered markers
    processedPoints.forEach((pt) => {
      const isFav = favorites.includes(pt.id);
      
      const popupHtml = `
        <div class="p-1 max-w-sm">
          <span class="inline-block px-2 py-0.5 text-[9px] font-bold tracking-wider rounded-none bg-[#00f2ff]/10 text-[#00f2ff] uppercase mb-1.5 border border-[#00f2ff]/20">
            ${pt.kategori}
          </span>
          <h3 class="font-serif italic text-base text-white tracking-tight leading-snug">
            ${pt.adi}
          </h3>
          <p class="text-[11px] text-white/50 mt-1.5 flex items-start gap-1">
            <svg class="w-3.5 h-3.5 text-[#00f2ff] mt-0.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path d="M12 2a8 8 0 00-8 8c0 5.25 8 12 8 12s8-6.75 8-12a8 8 0 00-8-8z"/>
            </svg>
            <span>${pt.adres}</span>
          </p>
          <div class="mt-3 flex items-center justify-between gap-4 border-t border-white/10 pt-2.5">
            <span class="text-[9px] font-mono font-medium text-white/30 uppercase">
              ${pt.ilce}
            </span>
            <button 
              id="pop-fav-${pt.id}" 
              class="flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase transition-colors ${
                isFav ? "text-rose-400 hover:text-rose-300" : "text-white/60 hover:text-[#00f2ff]"
              }"
            >
              <svg class="w-3.5 h-3.5" fill="${isFav ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/>
              </svg>
              <span>${isFav ? "FAVORİDE" : "FAVORİ EKLE"}</span>
            </button>
          </div>
        </div>
      `;

      const marker = L.marker([pt.enlem, pt.boylam], {
        icon: createCustomIcon(pt)
      })
        .addTo(map)
        .bindPopup(popupHtml, { minWidth: 220 });

      // Handle custom HTML clicks inside marker action triggers
      marker.on("popupopen", () => {
        setSelectedPoint(pt);
        const favBtn = document.getElementById(`pop-fav-${pt.id}`);
        if (favBtn) {
          favBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            toggleFavorite(pt.id);
            marker.closePopup();
          });
        }
      });

      markerClusterRef.current[pt.id] = marker;
    });

    // Cleanup on complete unmount
    return () => {
      // Avoid raw map resets inside the dynamic trigger loop
    };
  }, [loading, processedPoints, favorites]);

  // Track and show user location dynamically
  const requestUserGeoLocation = () => {
    if (!navigator.geolocation) {
      alert("Tarayıcınız konum servislerini desteklememektedir.");
      return;
    }

    setLocationLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setUserLocation({ lat, lng });
        setLocationLoading(false);

        if (mapRef.current) {
          // Add or replace live geodot marker
          if (userLocMarkerRef.current) {
            mapRef.current.removeLayer(userLocMarkerRef.current);
          }

          const userIcon = L.divIcon({
            className: "user-location-marker",
            iconSize: [16, 16],
            iconAnchor: [8, 8]
          });

          userLocMarkerRef.current = L.marker([lat, lng], { icon: userIcon })
            .addTo(mapRef.current)
            .bindPopup(
              `<div class="text-[11px] font-bold text-[#00f2ff] uppercase tracking-wider p-1 text-center">📌 ŞU AN BURADASINIZ</div>`
            );

          mapRef.current.setView([lat, lng], 14, { animate: true, duration: 1.5 });
        }
      },
      (err) => {
        console.error("GPS retrieval error:", err);
        alert("Konumunuza erişilemedi. Lütfen izin verdiğinizden emin olun.");
        setLocationLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Center on a specific point and open its bubble popup
  const handleFocusPoint = (pt: WifiPoint) => {
    setSelectedPoint(pt);
    if (mapRef.current) {
      mapRef.current.setView([pt.enlem, pt.boylam], 15, {
        animate: true,
        duration: 1.2
      });

      // Show map on mobile if clicking an item
      setShowMobileMap(true);

      const targetMarker = markerClusterRef.current[pt.id];
      if (targetMarker) {
        setTimeout(() => {
          targetMarker.openPopup();
        }, 1200);
      }
    }
  };

  // Find nearest wifi spot to user's current GPS location
  const handleFindNearestWifi = () => {
    if (!userLocation) {
      if (confirm("Bu özellik için önce konumunuza erişmemiz gerekiyor. Paylaşmak ister misiniz?")) {
        requestUserGeoLocation();
      }
      return;
    }

    // Calculate details
    let nearest: WifiPoint | null = null;
    let minDistance = Infinity;

    points.forEach((pt) => {
      const dist = getDistance(userLocation.lat, userLocation.lng, pt.enlem, pt.boylam);
      if (dist < minDistance) {
        minDistance = dist;
        nearest = pt;
      }
    });

    if (nearest) {
      handleFocusPoint(nearest);
    }
  };

  const toggleFavorite = (id: string) => {
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Extract districts list for filter UI dropdown
  const districts = ["All", ...Array.from(new Set(points.map((p) => p.ilce))).sort()];

  // Calculate stats
  const totalSpots = points.length;
  const filteredSpotsCount = processedPoints.length;
  const totalDistricts = new Set(points.map((p) => p.ilce)).size;

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-[#050505] text-[#e0e0e0] font-sans">
      
      {/* Dynamic Header */}
      <header className="flex items-center justify-between px-6 md:px-10 py-4 md:py-0 md:h-20 bg-[#050505] border-b border-white/5 shrink-0">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-full border border-[#00f2ff]/30 flex items-center justify-center shrink-0">
            <Wifi className="w-5 h-5 text-[#00f2ff]" />
          </div>
          <div>
            <h1 className="text-xl tracking-widest uppercase font-light text-white flex items-center gap-2">
              WizmirNET
            </h1>
            <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">İZMİR BÜYÜKŞEHİR BELEDİYESİ</p>
          </div>
        </div>

        {/* Info panel on top right */}
        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-white/5 border border-white/10 text-[10px] uppercase tracking-wider text-white/60 font-mono font-semibold">
            <span className="w-2 h-2 rounded-full bg-[#00f2ff] animate-pulse"></span>
            <span>Veri: {dataSource === "live_api" ? "CANLI API" : "ARŞİV"}</span>
          </div>
          <button
            onClick={() => {
              alert(
                "Bu harita, İzmir Büyükşehir Belediyesi WizmirNET ücretsiz wifi noktalarını kolayca bulmanız için geliştirilmiştir.\n\nİnternete bağlanmak için ilgili noktalarda 'WizmirNET' kablosuz ağ yayınına bağlanıp belediye kimlik doğrulamasını tamamlayabilirsiniz."
              );
            }}
            className="flex items-center justify-center w-9 h-9 text-white/40 hover:text-[#00f2ff] hover:bg-white/5 border border-transparent hover:border-white/10 transition-colors rounded-none"
            title="Bilgi"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Body Split Panel */}
      <main className="flex flex-1 overflow-hidden relative">
        
        {/* Left Side: Filter, Stats and Points List */}
        <div 
          className={`flex flex-col border-r border-white/5 bg-[#080808] transition-all duration-300 z-10 
            w-full md:w-[420px] lg:w-[460px] shrink-0 h-full absolute md:relative
            ${showMobileMap ? "translate-x-[-100%] md:translate-x-0" : "translate-x-0"}`}
        >
          {/* Search bar inside Sidebar */}
          <div className="p-6 border-b border-white/5 bg-[#080808] space-y-4 shrink-0">
            <div className="relative">
              <Search className="absolute left-4 top-3.5 w-4 h-4 text-white/40" />
              <input
                type="text"
                placeholder="Bölge, mahalle veya ilçe ara..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-none py-3 pl-11 pr-4 text-xs font-light text-white focus:outline-none focus:border-[#00f2ff]/50 transition-colors placeholder:text-white/20"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-4 top-3.5 text-white/40 hover:text-[#00f2ff]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Quick stats on filter results */}
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 bg-white/[0.02] border border-white/5 text-center">
                <span className="block text-[8.5px] text-white/40 font-semibold uppercase tracking-widest">Toplam</span>
                <span className="text-sm font-light text-white font-mono">{totalSpots}</span>
              </div>
              <div className="p-2.5 bg-white/[0.02] border border-white/5 text-center">
                <span className="block text-[8.5px] text-white/40 font-semibold uppercase tracking-widest">İlçe</span>
                <span className="text-sm font-light text-white font-mono">{totalDistricts}</span>
              </div>
              <div className="p-2.5 bg-[#00f2ff]/5 border border-[#00f2ff]/10 text-center">
                <span className="block text-[8.5px] text-[#00f2ff] font-bold uppercase tracking-widest">Bulunan</span>
                <span className="text-sm font-bold text-[#00f2ff] font-mono">{filteredSpotsCount}</span>
              </div>
            </div>

            {/* Segment Tab Controls */}
            <div className="flex border-b border-white/5 pt-1">
              <button
                onClick={() => {
                  setActiveTab("all");
                  setSelectedCategory("All");
                  setSelectedDistrict("All");
                }}
                className={`flex-1 py-3 text-[10px] uppercase font-semibold tracking-wider border-b-2 text-center transition-all ${
                  activeTab === "all"
                    ? "border-[#00f2ff] text-[#00f2ff]"
                    : "border-transparent text-white/40 hover:text-white"
                }`}
              >
                TÜM NOKTALAR
              </button>
              <button
                onClick={() => {
                  setActiveTab("favorites");
                }}
                className={`flex-1 py-3 text-[10px] uppercase font-semibold tracking-wider border-b-2 text-center transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === "favorites"
                    ? "border-rose-500 text-rose-400"
                    : "border-transparent text-white/40 hover:text-white"
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${activeTab === 'favorites' ? 'fill-rose-500 text-rose-500' : ''}`} />
                FAVORİLER ({favorites.length})
              </button>
            </div>

            {/* Filter Dropdowns */}
            <div className="flex gap-2">
              {/* Category dropdown */}
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value as WifiCategory | "All")}
                className="flex-1 px-3 py-2.5 text-[11px] font-medium rounded-none border border-white/10 bg-[#0c0c0c] text-white/80 focus:outline-none focus:border-[#00f2ff]/50 transition-colors"
              >
                <option value="All">🔍 TÜM KATEGORİLER</option>
                {Object.values(WifiCategory).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat.toUpperCase()}
                  </option>
                ))}
              </select>

              {/* District dropdown */}
              <select
                value={selectedDistrict}
                onChange={(e) => setSelectedDistrict(e.target.value)}
                className="flex-1 px-3 py-2.5 text-[11px] font-medium rounded-none border border-white/10 bg-[#0c0c0c] text-white/80 focus:outline-none focus:border-[#00f2ff]/50 transition-colors"
              >
                <option value="All">📍 TÜM İLÇELER</option>
                {districts
                  .filter((d) => d !== "All")
                  .map((d) => (
                    <option key={d as string} value={d as string}>
                      {(d as string).toUpperCase()}
                    </option>
                  ))}
              </select>
            </div>

            {/* Location tools */}
            <div className="flex gap-2 shrink-0">
              <button
                onClick={requestUserGeoLocation}
                disabled={locationLoading}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-none border border-white/10 bg-white/5 text-[10px] uppercase tracking-wider font-bold text-white/80 hover:bg-white/[0.08] hover:text-[#00f2ff] transition-all disabled:opacity-40 cursor-pointer"
              >
                <Compass className={`w-3.5 h-3.5 text-[#00f2ff] ${locationLoading ? "animate-spin" : ""}`} />
                <span>{userLocation ? "KONUM GÜNCELLE" : "KONUMUMU BUL"}</span>
              </button>

              <button
                onClick={handleFindNearestWifi}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-none bg-[#00f2ff]/10 border border-[#00f2ff]/30 text-[10px] uppercase tracking-wider font-extrabold text-[#00f2ff] hover:bg-[#00f2ff]/20 transition-all cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5 text-[#00f2ff] animate-pulse" />
                <span>EN YAKIN NOKTA</span>
              </button>
            </div>
          </div>

          {/* List display scroll area */}
          <div className="flex-1 overflow-y-auto divide-y divide-white/5 bg-[#050505]">
            {loading ? (
              <div className="flex flex-col items-center justify-center h-48 py-12">
                <div className="w-10 h-10 border-2 border-[#00f2ff]/40 border-t-transparent rounded-full animate-spin"></div>
                <p className="mt-4 text-[11px] font-medium text-white/40 uppercase tracking-widest">YÜKLENİYOR...</p>
              </div>
            ) : processedPoints.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-8 py-16 text-center">
                <div className="flex items-center justify-center w-12 h-12 rounded-full bg-white/5 text-white/20 mb-3">
                  <AlertCircle className="w-6 h-6 text-[#00f2ff]/70" />
                </div>
                <h3 className="text-xs font-semibold text-white uppercase tracking-wider">Sonuç Bulunamadı</h3>
                <p className="text-[11px] text-white/40 max-w-xs mt-1">
                  Seçtiğiniz kriterlere uygun Wi-Fi noktası bulunamadı.
                </p>
                {(searchQuery || selectedCategory !== "All" || selectedDistrict !== "All" || activeTab === "favorites") && (
                  <button
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("All");
                      setSelectedDistrict("All");
                      setActiveTab("all");
                    }}
                    className="mt-4 px-4 py-2 text-[10px] tracking-wider uppercase font-bold text-[#00f2ff] bg-[#00f2ff]/10 hover:bg-[#00f2ff]/20 transition-colors cursor-pointer"
                  >
                    Filtreleri Sıfırla
                  </button>
                )}
              </div>
            ) : (
              processedPoints.map((pt) => {
                const isFav = favorites.includes(pt.id);
                const isFocused = selectedPoint?.id === pt.id;

                return (
                  <div
                    key={pt.id}
                    onClick={() => handleFocusPoint(pt)}
                    className={`p-5 flex flex-col gap-2.5 cursor-pointer transition-all duration-200 select-none border-l-2 ${
                      isFocused 
                        ? "bg-white/[0.04] border-[#00f2ff]" 
                        : "bg-[#080808]/40 hover:bg-white/[0.02] border-transparent"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`inline-block px-2 py-0.5 text-[9px] font-semibold tracking-wider rounded-none uppercase text-white/50 bg-[#151515] border border-white/5`}>
                            {pt.kategori}
                          </span>
                          <span className="inline-block px-1.5 py-0.5 text-[9px] font-medium rounded-none text-[#00f2ff] bg-[#00f2ff]/10 uppercase tracking-wide">
                            {pt.ilce}
                          </span>
                          {pt.distance !== null && (
                            <span className="inline-block px-1.5 py-0.5 text-[9px] font-mono font-bold rounded-none text-emerald-400 bg-emerald-500/10">
                              🚶 {pt.distance < 1 
                                ? `${Math.round(pt.distance * 1000)} m` 
                                : `${pt.distance.toFixed(1)} km`}
                            </span>
                          )}
                        </div>
                        <h3 className="font-serif italic text-[17px] text-white tracking-wide leading-snug pt-0.5">
                          {pt.adi}
                        </h3>
                      </div>

                      {/* Favorite Button on Card */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(pt.id);
                        }}
                        className={`p-1.5 transition-colors shrink-0 cursor-pointer rounded-none border ${
                          isFav 
                            ? "text-rose-400 border-rose-500/30 bg-rose-500/5 hover:bg-rose-500/10" 
                            : "text-white/30 border-white/5 hover:text-white hover:bg-white/5"
                        }`}
                        title={isFav ? "Favorilerden Çıkar" : "Favorilere Ekle"}
                      >
                        <Heart className="w-3.5 h-3.5" fill={isFav ? "currentColor" : "none"} />
                      </button>
                    </div>

                    <p className="text-[11px] text-white/40 flex items-start gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#00f2ff]/50 mt-0.5 shrink-0" />
                      <span className="line-clamp-2 leading-relaxed">{pt.adres}</span>
                    </p>

                    <div className="flex items-center justify-between text-[9px] text-white/30 pt-1.5 border-t border-white/5 mt-0.5">
                      <span className="font-mono tracking-wider uppercase">🏡 {pt.mahalle} MAH.</span>
                      <span className="flex items-center gap-0.5 text-[#00f2ff] font-bold uppercase tracking-wider group">
                        <span>DETAY & HARİTA</span>
                        <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Side: Map Container */}
        <div 
          className={`flex-1 h-full relative transition-all duration-300 
            ${showMobileMap ? "z-20 block" : "z-0 hidden md:block"}`}
        >
          <div id="wifi-map" className="w-full h-full bg-slate-250 z-0"></div>

          {/* Floaters on map */}
          {/* Dynamic Details Overlay (Desktop Only) */}
          <div className="absolute bottom-8 right-8 bg-[#151515] border border-white/10 p-6 w-80 shadow-2xl z-[1000] hidden lg:block pointer-events-auto">
            {selectedPoint ? (
              <div>
                <div className="flex items-center justify-between mb-3 border-b border-white/5 pb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-[#00f2ff] animate-pulse"></div>
                    <span className="text-[9px] uppercase tracking-widest text-[#00f2ff] font-bold">{selectedPoint.kategori}</span>
                  </div>
                  <span className="text-[9px] uppercase tracking-widest text-white/30 font-semibold">{selectedPoint.ilce}</span>
                </div>
                <h2 className="font-serif italic text-2xl text-white mb-2 tracking-wide leading-snug">{selectedPoint.adi}</h2>
                <p className="text-xs text-white/50 leading-relaxed mb-4">{selectedPoint.adres}</p>
                <div className="flex gap-2 mb-4">
                  <div className="flex-1 py-1.5 px-2 bg-white/[0.02] border border-white/5 text-center">
                    <span className="block text-[8px] text-white/30 uppercase tracking-widest font-semibold">MAHALLE</span>
                    <span className="text-[10px] font-semibold text-white truncate max-w-full block leading-4">{selectedPoint.mahalle}</span>
                  </div>
                  {typeof selectedPoint.distance === "number" && (
                    <div className="flex-1 py-1.5 px-2 bg-white/[0.02] border border-white/5 text-center">
                      <span className="block text-[8px] text-emerald-400 uppercase tracking-widest font-semibold">MESAFE</span>
                      <span className="text-[10px] font-bold text-[#00f2ff] block leading-4">
                        🚶 {selectedPoint.distance < 1 
                          ? `${Math.round(selectedPoint.distance * 1000)} m` 
                          : `${selectedPoint.distance.toFixed(1)} km`}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => toggleFavorite(selectedPoint.id)}
                    className={`flex-1 flex items-center justify-center gap-1.5 border py-2.5 text-[9px] uppercase tracking-widest transition-all rounded-none ${
                      favorites.includes(selectedPoint.id)
                        ? "border-rose-500/40 text-rose-400 bg-rose-500/5 hover:bg-rose-500/10"
                        : "border-white/10 text-white/60 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Heart className="w-3 h-3" fill={favorites.includes(selectedPoint.id) ? "currentColor" : "none"} />
                    <span>{favorites.includes(selectedPoint.id) ? "Favoride" : "Favoriye Ekle"}</span>
                  </button>
                  <button 
                    onClick={() => {
                      if (mapRef.current) {
                        mapRef.current.setView([selectedPoint.enlem, selectedPoint.boylam], 17, { animate: true });
                      }
                    }}
                    className="flex-1 border border-[#00f2ff]/40 text-[#00f2ff]/90 py-2.5 text-[9px] uppercase tracking-widest hover:bg-[#00f2ff] hover:text-black transition-colors rounded-none"
                  >
                    YAKINLAŞ
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-2 h-2 rounded-full bg-[#00f2ff] animate-pulse"></div>
                  <h4 className="text-xs uppercase tracking-widest text-white">WizmirNET ÖZETİ</h4>
                </div>
                <h2 className="font-serif italic text-2xl text-white mb-2 leading-relaxed">Etkin ve Ücretsiz Bağlantı</h2>
                <p className="text-xs text-white/40 leading-relaxed mb-6">
                  İzmir Büyükşehir Belediyesi WizmirNET ücretsiz wifi noktaları ile tüm meydanlarda, sahillerde, parklarda kesintisiz mobil genişbanda erişebilirsiniz.
                </p>
                <button
                  onClick={handleFindNearestWifi}
                  className="w-full border border-[#00f2ff] text-[#00f2ff] py-3 text-[10px] uppercase tracking-[0.2em] hover:bg-[#00f2ff] hover:text-black transition-colors cursor-pointer rounded-none"
                >
                  EN YAKIN NOKTAYA BAĞLAN
                </button>
              </div>
            )}
          </div>

          {/* Selected Point Overlay (Mobile Card Overlay) */}
          {selectedPoint && (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 w-[90%] sm:max-w-md p-5 rounded-none bg-[#151515] border border-white/10 shadow-xl z-[1000] space-y-3 block md:hidden pointer-events-auto">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 text-[9px] font-bold rounded-none bg-white/5 border border-white/10 text-white/60 uppercase">
                      {selectedPoint.kategori}
                    </span>
                    <span className="px-1.5 py-0.5 text-[9px] font-semibold rounded-none bg-[#00f2ff]/10 text-[#00f2ff] uppercase">
                      {selectedPoint.ilce}
                    </span>
                  </div>
                  <h3 className="font-serif italic text-lg text-white leading-snug">{selectedPoint.adi}</h3>
                </div>
                <button
                  onClick={() => setSelectedPoint(null)}
                  className="p-1.5 rounded-none border border-white/5 bg-white/5 text-white/40 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-white/40 flex items-start gap-1 leading-relaxed">
                <MapPin className="w-3.5 h-3.5 text-[#00f2ff]/50 mt-0.5 shrink-0" />
                <span>{selectedPoint.adres}</span>
              </p>

              <div className="pt-2.5 border-t border-white/5 flex items-center justify-between gap-4">
                <button
                  onClick={() => toggleFavorite(selectedPoint.id)}
                  className={`flex items-center gap-1.5 text-xs font-bold transition-colors ${
                    favorites.includes(selectedPoint.id) ? "text-rose-400" : "text-white/40"
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" fill={favorites.includes(selectedPoint.id) ? "currentColor" : "none"} />
                  <span>Sık Kullanılan</span>
                </button>

                {typeof selectedPoint.distance === "number" && (
                  <span className="text-xs font-mono font-extrabold text-[#00f2ff] bg-[#00f2ff]/10 px-2 py-0.5 border border-[#00f2ff]/20">
                    🚶 {selectedPoint.distance < 1 
                      ? `${Math.round(selectedPoint.distance * 1000)} m` 
                      : `${selectedPoint.distance.toFixed(1)} km`}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Quick Floating Controls upper-left */}
          <div className="absolute top-4 left-4 z-[1000] flex flex-col gap-2 pointer-events-auto">
            <button
              onClick={requestUserGeoLocation}
              disabled={locationLoading}
              className="flex items-center justify-center w-10 h-10 rounded-none bg-[#151515] hover:bg-white/5 transition-colors text-white/60 hover:text-white border border-white/10 cursor-pointer"
              title="Konumu Bul"
            >
              <Compass className={`w-5 h-5 ${locationLoading ? "animate-spin" : ""}`} />
            </button>
            <button
              onClick={handleFindNearestWifi}
              className="flex items-center justify-center w-10 h-10 rounded-none bg-[#00f2ff]/10 hover:bg-[#00f2ff]/20 text-[#00f2ff] hover:text-white border border-[#00f2ff]/40 transition-colors cursor-pointer"
              title="En Yakın Wi-Fi Noktası"
            >
              <Navigation className="w-5 h-5 animate-pulse" />
            </button>
          </div>
        </div>

      </main>

      {/* Floating Bottom Navigation Bar for Mobile Only */}
      <footer className="md:hidden shrink-0 border-t border-white/5 bg-[#030303] px-6 py-3 flex items-center justify-around z-30">
        <button
          onClick={() => setShowMobileMap(false)}
          className={`flex flex-col items-center gap-1 hover:text-[#00f2ff] transition-colors cursor-pointer ${
            !showMobileMap ? "text-[#00f2ff] font-bold" : "text-white/40"
          }`}
        >
          <List className="w-5 h-5" />
          <span className="text-[10px] uppercase tracking-wider">Noktalar</span>
        </button>
        <button
          onClick={() => setShowMobileMap(true)}
          className={`flex flex-col items-center gap-1 hover:text-[#00f2ff] transition-colors cursor-pointer ${
            showMobileMap ? "text-[#00f2ff] font-bold" : "text-white/40"
          }`}
        >
          <MapIcon className="w-5 h-5" />
          <span className="text-[10px] uppercase tracking-wider">Harita</span>
        </button>
      </footer>

    </div>
  );
}
