import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { getStaticWifiPoints } from "./src/data/staticWifiPoints";
import { WifiPoint, WifiCategory } from "./src/types";

// Dynamic analyzer to map incoming items into structured categories
function categorizeName(name: string): WifiCategory {
  const cleanName = name.toUpperCase();
  if (cleanName.includes("AKTARMA MERKEZI") || cleanName.includes("AKTARMA")) {
    return WifiCategory.AKTARMA;
  } else if (
    cleanName.includes("METRO") ||
    cleanName.includes("ISTASYON") ||
    cleanName.includes("HAT:") ||
    cleanName.includes("TRAMVAY") ||
    cleanName.includes("GISE") ||
    cleanName.includes("STADYUM")
  ) {
    return WifiCategory.METRO;
  } else if (
    cleanName.includes("PARK") ||
    cleanName.includes("GOLET") ||
    cleanName.includes("GÖLET") ||
    cleanName.includes("BAHCES") ||
    cleanName.includes("BAHÇES") ||
    cleanName.includes("BOSNA") ||
    cleanName.includes("KANDERE") ||
    cleanName.includes("YASAYAN") ||
    cleanName.includes("YAŞAYAN")
  ) {
    return WifiCategory.PARK;
  } else if (
    cleanName.includes("SAHIL") ||
    cleanName.includes("SAHİL") ||
    cleanName.includes("ISKELE") ||
    cleanName.includes("İSKELE") ||
    cleanName.includes("MARINA") ||
    cleanName.includes("MARİNA")
  ) {
    return WifiCategory.SAHIL;
  } else if (
    cleanName.includes("KUTUPHANE") ||
    cleanName.includes("KÜTÜPHANE") ||
    cleanName.includes("TIYATRO") ||
    cleanName.includes("TİYATRO") ||
    cleanName.includes("KULTUR") ||
    cleanName.includes("KÜLTÜR") ||
    cleanName.includes("SANAT") ||
    cleanName.includes("FABLAB") ||
    cleanName.includes("SAYGUN") ||
    cleanName.includes("BUZ PISTI")
  ) {
    return WifiCategory.KULTUR;
  } else if (
    cleanName.includes("BELEDIYE") ||
    cleanName.includes("HUZUREVI") ||
    cleanName.includes("HUZUREVİ") ||
    cleanName.includes("SOSYAL") ||
    cleanName.includes("HIZMET") ||
    cleanName.includes("HİZMET") ||
    cleanName.includes("ZABITA") ||
    cleanName.includes("YURT") ||
    cleanName.includes("ENGEL")
  ) {
    return WifiCategory.SOSYAL;
  }
  return WifiCategory.DIGER;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // JSON parsing support
  app.use(express.json());

  // API Route to fetch WizmirNET WiFi points
  app.get("/api/wifi-points", async (req, res) => {
    try {
      console.log("Izmir Wifi API Proxy: Fetching live wifi points...");
      
      // Dynamic fetch with 4-second timeout limit
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const response = await fetch("https://openapi.izmir.bel.tr/api/ibb/cbs/wizmirnetnoktalari", {
        headers: {
          "Accept": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`API returned standard error status: ${response.status}`);
      }

      const data = await response.json();
      console.log("Izmir Wifi API Proxy: Successfully retrieved live data from Izmir Municipality API!");

      // If response data is valid and structured, transform it!
      const rawPoints = Array.isArray(data) 
        ? data 
        : (data && Array.isArray(data.onemliyer) ? data.onemliyer : null);

      if (rawPoints && rawPoints.length > 0) {
        const transformed: WifiPoint[] = [];
        const seen = new Set<string>();

        rawPoints.forEach((item: any, idx: number) => {
          const adi = (item.ADI || item.adi || "").replace(/_/g, " ").trim();
          const ilce = (item.ILCE || item.ilce || "İZMİR").trim();
          const mahalle = (item.MAHALLE || item.mahalle || "").trim();
          const yol = (item.YOL || item.yol || "").trim();
          
          let enlemRaw = item.ENLEM || item.enlem;
          let boylamRaw = item.BOYLAM || item.boylam;
          
          if (!enlemRaw || !boylamRaw) return;

          const enlem = typeof enlemRaw === "string" 
            ? parseFloat(enlemRaw.replace(",", ".")) 
            : parseFloat(enlemRaw);

          const boylam = typeof boylamRaw === "string" 
            ? parseFloat(boylamRaw.replace(",", ".")) 
            : parseFloat(boylamRaw);

          if (isNaN(enlem) || isNaN(boylam)) return;

          const key = `${adi.toUpperCase()}_${enlem.toFixed(5)}_${boylam.toFixed(5)}`;
          if (seen.has(key)) return;
          seen.add(key);

          const ilceId = parseInt(item.ILCEID || item.ilceid) || 0;
          const kategori = categorizeName(adi);
          const adres = `${mahalle} Mah. ${yol ? yol + " Sok./Yol" : ""}, ${ilce}/İzmir`;

          transformed.push({
            id: `api-station-${idx}`,
            ilce,
            ilceId,
            mahalle,
            adi,
            enlem,
            boylam,
            yol,
            kategori,
            adres
          });
        });

        if (transformed.length > 0) {
          return res.json({ source: "live_api", data: transformed });
        }
      }
      
      throw new Error("API returned empty or unexpected structure.");

    } catch (error: any) {
      console.warn("Izmir Wifi API Proxy warning: API fetch offline or failed. Falling back to robust bundled dataset.", error.message);
      // Seamlessly fall back to pre-pasted stable data
      const staticPoints = getStaticWifiPoints();
      res.json({ source: "fallback_static", data: staticPoints });
    }
  });

  // Serve static files / Vite middleware
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Express server and Vite routing active on port ${PORT}`);
  });
}

startServer();
