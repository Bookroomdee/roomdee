"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
// Import marker images from the leaflet package itself — avoids CDN dependency and CSP issues
// (unpkg.com would need to be in img-src CSP and leaks user IP to a third party)
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

// Fix Leaflet default marker icons (broken in webpack/Turbopack bundlers)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon.src,
  iconRetinaUrl: markerIcon2x.src,
  shadowUrl: markerShadow.src,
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
      onChange(parseFloat(lat.toFixed(6)), parseFloat(lng.toFixed(6)));
    });

    leafletMap.current = map;
    // STALE-REF FIX: reset markerRef in cleanup so the next mount starts fresh.
    // Without this, markerRef.current still points to a destroyed Marker instance.
    return () => {
      map.remove();
      leafletMap.current = null;
      markerRef.current = null;
    };
  }, [onChange]);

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
