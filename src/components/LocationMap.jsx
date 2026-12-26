import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { G, BD, MT } from "../constants/design.js";
import { parsePoint, pointToFields } from "../utilities/mapPoint.js";

setWorkerUrl(workerUrl);

const STYLE_URL = "https://tiles.openfreemap.org/styles/bright";
const INDONESIA = { center: [118, -2.5], zoom: 3.5 };
const SHOP_ZOOM = 17;
const LOAD_TIMEOUT_MS = 15000;
const LOCALE = {
  "Map.Title": "Peta lokasi presensi",
  "Marker.Title": "Titik presensi",
  "NavigationControl.ZoomIn": "Perbesar",
  "NavigationControl.ZoomOut": "Perkecil",
};

export default function LocationMap({ latitude, longitude, onPick }) {
  const box = useRef(null);
  const view = useRef(null);
  const picked = useRef(null);
  const pick = useRef(onPick);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("loading");
  pick.current = onPick;

  useEffect(() => {
    setStatus("loading");
    let map;
    try {
      map = new MapLibreMap({
        container: box.current, style: STYLE_URL, ...INDONESIA, locale: LOCALE,
        attributionControl: { compact: false }, dragRotate: false, pitchWithRotate: false, touchPitch: false,
      });
    } catch (error) {
      // Komputer tanpa WebGL.
      console.error("[Peta] Tidak bisa dibuat:", error);
      setStatus("failed");
      return undefined;
    }
    const marker = new Marker({ color: G, draggable: true });
    const choose = (lngLat) => {
      const fields = pointToFields(lngLat.wrap());
      picked.current = `${fields.latitude},${fields.longitude}`;
      pick.current(fields);
    };
    let loaded = false, broken = false;
    const timer = setTimeout(() => setStatus("failed"), LOAD_TIMEOUT_MS);
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.on("click", (event) => choose(event.lngLat));
    marker.on("dragend", () => choose(marker.getLngLat()));
    map.on("load", () => { loaded = true; clearTimeout(timer); if (!broken) setStatus("ready"); });
    map.on("error", ({ error }) => {
      console.warn("[Peta]", error?.message);
      // Setelah peta tampil, satu ubin yang gagal bukan masalah kecuali koneksi putus.
      if (loaded && navigator.onLine) return;
      broken = true;
      setStatus("failed");
    });
    view.current = { map, marker };
    return () => { clearTimeout(timer); view.current = null; map.remove(); };
  }, [attempt]);

  useEffect(() => {
    if (!view.current) return;
    const { map, marker } = view.current;
    const point = parsePoint(latitude, longitude);
    if (!point) { marker.remove(); return; }
    marker.setLngLat(point).addTo(map);
    // Titik dari klik sudah terlihat; hanya titik dari Edit atau ketikan yang dipusatkan.
    if (picked.current !== `${latitude},${longitude}`) map.jumpTo({ center: point, zoom: SHOP_ZOOM });
    picked.current = null;
  }, [latitude, longitude, attempt]);

  return <div>
    <div ref={box} style={{ height: 280, border: `1px solid ${BD}`, borderRadius: 4, background: "#f2efe9" }} />
    {status === "failed"
      ? <p role="alert" style={{ background: "#fff7e6", color: "#7a4b00", padding: 8, marginTop: 6 }}>
        Peta tidak bisa dimuat. Periksa koneksi internet, atau isi latitude dan longitude di bawah.{" "}
        <button type="button" onClick={() => setAttempt((n) => n + 1)} style={{ color: G, fontWeight: 700, textDecoration: "underline" }}>Coba lagi</button>
      </p>
      : <p role="status" style={{ color: MT, marginTop: 4 }}>{status === "loading" ? "Memuat peta…" : "Klik peta untuk memilih titik presensi, atau geser penandanya."}</p>}
  </div>;
}
