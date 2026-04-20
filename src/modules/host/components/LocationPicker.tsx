"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import L from "leaflet";

// Turbopack does not return StaticImageData from node_modules PNG imports at runtime.
// Copy marker PNGs to public/leaflet/ and reference as static URL strings instead.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: "/leaflet/marker-icon.png",
  iconRetinaUrl: "/leaflet/marker-icon-2x.png",
  shadowUrl: "/leaflet/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

type Props = {
  latitude: number | null;
  longitude: number | null;
  onChange: (lat: number, lng: number) => void;
};

export function LocationPicker({ latitude, longitude, onChange }: Props) {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMap = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  // Always holds the latest onChange — map click handler reads from ref so we never
  // need onChange in the map init effect's deps (which would teardown/recreate the map).
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!mapRef.current || leafletMap.current) return;

    const DEFAULT_CENTER: [number, number] = [13.7563, 100.5018]; // Bangkok
    const map = L.map(mapRef.current).setView(DEFAULT_CENTER, 11);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
    }).addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        markerRef.current = L.marker([lat, lng]).addTo(map);
      }
      onChangeRef.current(parseFloat(lat.toFixed(6)), parseFloat(lng.toFixed(6)));
    });

    leafletMap.current = map;
    // STALE-REF FIX: reset markerRef in cleanup so the next mount starts fresh.
    return () => {
      map.remove();
      leafletMap.current = null;
      markerRef.current = null;
    };
  }, []); // deps=[] — map init runs once; onChange decoupled via onChangeRef

  // Sync marker when lat/lng controlled externally (e.g. from manual input fields)
  useEffect(() => {
    if (!leafletMap.current || latitude === null || longitude === null) return;
    if (markerRef.current) {
      markerRef.current.setLatLng([latitude, longitude]);
    } else {
      markerRef.current = L.marker([latitude, longitude]).addTo(leafletMap.current);
    }
    leafletMap.current.setView([latitude, longitude], leafletMap.current.getZoom());
  }, [latitude, longitude]);

  return <div ref={mapRef} style={{ height: "350px", width: "100%", borderRadius: "8px" }} />;
}
