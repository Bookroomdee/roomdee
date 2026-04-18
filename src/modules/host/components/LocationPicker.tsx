"use client";

import { useEffect, useRef } from "react";

type Props = {
  latitude: number | null;
  longitude: number | null;
  onChange: (lat: number, lng: number) => void;
};

// Full Leaflet implementation in Task 11 (Sub-PR 3b).
// This stub renders a placeholder map div so the build passes.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function LocationPicker({ latitude, longitude, onChange: _onChange }: Props) {
  const mapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Leaflet will be wired up in Task 11
  }, [latitude, longitude]);

  return (
    <div
      ref={mapRef}
      style={{ height: "350px", width: "100%", borderRadius: "8px" }}
      className="flex items-center justify-center bg-gray-100 text-sm text-gray-400"
    >
      Map loading... (Leaflet wired in Task 11)
    </div>
  );
}
