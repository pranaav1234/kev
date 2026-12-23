import { useCallback, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  MapMouseEvent,
  Pin,
} from '@vis.gl/react-google-maps';
import { Crosshair, ExternalLink, MapPin } from 'lucide-react';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

interface SiteLocationMapProps {
  value: LatLngPoint;
  onChange?: (next: LatLngPoint) => void;
  editable?: boolean;
  label?: string;
  heightClass?: string;
}

// Default center: Adyar, Chennai
export const DEFAULT_CHENNAI_COORDS: LatLngPoint = {
  lat: 13.0067,
  lng: 80.255,
};

export function SiteLocationMap({
  value,
  onChange,
  editable = false,
  label = 'Site Location',
  heightClass = 'h-[320px]',
}: SiteLocationMapProps) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [center, setCenter] = useState<LatLngPoint>(value);

  const handleMapClick = useCallback(
    (event: MapMouseEvent) => {
      if (!editable || !onChange) return;
      const latLng = event.detail.latLng;
      if (!latLng) return;
      const next = {
        lat: Number(latLng.lat.toFixed(6)),
        lng: Number(latLng.lng.toFixed(6)),
      };
      onChange(next);
      setCenter(next);
      setGeoError('');
    },
    [editable, onChange]
  );

  const handleUseCurrentLocation = () => {
    if (!editable || !onChange) return;
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        onChange(next);
        setCenter(next);
        setLocating(false);
      },
      () => {
        setGeoError('Location permission denied or unavailable. Click directly on the map to drop a pin.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const directionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${value.lat},${value.lng}`
  )}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[#5A544C]">
          <MapPin className="h-3.5 w-3.5 text-[#B85C38]" />
          <span className="font-medium text-[#1C1B19]">{label}</span>
          <span className="font-mono tabular-nums text-[#6A645B]">
            {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <button
              type="button"
              disabled={locating}
              onClick={handleUseCurrentLocation}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#D4CEC4] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1B19] hover:border-[#B85C38] disabled:opacity-50"
            >
              <Crosshair className="h-3.5 w-3.5 text-[#B85C38]" />
              {locating ? 'Locating...' : 'Use Current Location'}
            </button>
          )}
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-[#D4CEC4] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1B19] hover:border-[#1C1B19]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Track in Google Maps
          </a>
        </div>
      </div>

      {geoError && <p className="text-xs text-red-700">{geoError}</p>}

      <div className={`relative w-full overflow-hidden rounded-lg border border-[#E4DFD8] bg-[#ECE8E1] ${heightClass}`}>
        {apiKey ? (
          <APIProvider apiKey={apiKey} language="en" region="IN">
            <GoogleMap
              center={center}
              defaultZoom={14}
              mapId="DEMO_MAP_ID"
              gestureHandling="greedy"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              onCameraChanged={(ev) => setCenter(ev.detail.center)}
              onClick={handleMapClick}
              style={{ width: '100%', height: '100%' }}
            >
              <AdvancedMarker
                position={value}
                draggable={editable}
                onDragEnd={(ev) => {
                  if (!editable || !onChange || !ev.latLng) return;
                  const next = {
                    lat: Number(ev.latLng.lat().toFixed(6)),
                    lng: Number(ev.latLng.lng().toFixed(6)),
                  };
                  onChange(next);
                  setCenter(next);
                }}
                title={label}
              >
                <Pin background="#B85C38" glyphColor="#FFFFFF" borderColor="#1C1B19" />
              </AdvancedMarker>
            </GoogleMap>
          </APIProvider>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-sm text-[#5A544C]">
            <MapPin className="h-6 w-6 text-[#B85C38]" />
            <p className="mt-2 font-medium text-[#1C1B19]">Google Maps API key is not configured.</p>
            <p className="mt-1 text-xs text-[#6A645B]">
              Enable Google Maps in Settings → Secrets (`VITE_GOOGLE_MAPS_API_KEY`) to display the interactive map.
            </p>
          </div>
        )}
      </div>

      {editable && (
        <p className="text-[11px] text-[#6A645B]">
          Click anywhere on the map, drag the pin, or tap Use Current Location to mark your exact construction site.
        </p>
      )}
    </div>
  );
}
