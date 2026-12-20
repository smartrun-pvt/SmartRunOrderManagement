import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Loader2, MapPin, Minus, Plus } from 'lucide-react';

interface OrderTrackingMapProps {
  address: string;
  recipientName?: string | null;
  shortLocation?: string | null;
  hubLabel?: string | null;
  originAddress?: string | null;
}

interface ResolvedPlace {
  lat: number;
  lng: number;
  displayName: string;
  formattedAddress: string;
}

interface LatLngPoint {
  lat: number;
  lng: number;
}

interface InFlightSearch {
  key: string;
  promise: Promise<ResolvedPlace | null>;
}

interface InFlightRoute {
  key: string;
  promise: Promise<LatLngPoint[]>;
}

const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const MAPS_MAP_ID = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID').trim();
const ROUTE_COLOR = '#F95738';

const toLatLngPoint = (
  point: google.maps.LatLng | google.maps.LatLngLiteral | google.maps.LatLngAltitude | null | undefined
): LatLngPoint | null => {
  if (!point) return null;
  const lat = typeof point.lat === 'function' ? point.lat() : Number(point.lat);
  const lng = typeof point.lng === 'function' ? point.lng() : Number(point.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
};

const DEFAULT_FALLBACK_MIN_ZOOM = 14;
const MAX_MAP_ZOOM = 18;

const buildPaddedBounds = (
  points: LatLngPoint[],
  paddingFactor = 0.15,
  minPadDegrees = 0.002
): google.maps.LatLngBoundsLiteral => {
  let north = -Infinity;
  let south = Infinity;
  let east = -Infinity;
  let west = Infinity;

  for (const pt of points) {
    if (pt.lat > north) north = pt.lat;
    if (pt.lat < south) south = pt.lat;
    if (pt.lng > east) east = pt.lng;
    if (pt.lng < west) west = pt.lng;
  }

  const latPad = Math.max(minPadDegrees, (north - south) * paddingFactor);
  const lngPad = Math.max(minPadDegrees, (east - west) * paddingFactor);

  return {
    north: Math.min(85, north + latPad),
    south: Math.max(-85, south - latPad),
    east: east + lngPad,
    west: west - lngPad,
  };
};

/**
 * Minimal stacked + / − zoom control matching the clean reference design.
 * Intentionally renders no other map controls (no compass, pegman, or layer toggles).
 * Respects locked minZoom so users cannot zoom out past the warehouse/destination frame.
 */
const MinimalZoomControls: React.FC<{ minZoom: number }> = ({ minZoom }) => {
  const map = useMap();
  const [currentZoom, setCurrentZoom] = useState<number>(15);

  useEffect(() => {
    if (!map) return;
    const syncZoom = () => {
      const z = map.getZoom();
      if (typeof z === 'number' && Number.isFinite(z)) {
        setCurrentZoom(z);
      }
    };
    syncZoom();
    const listener = map.addListener('zoom_changed', syncZoom);
    return () => {
      listener.remove();
    };
  }, [map]);

  const atMinZoom = currentZoom <= minZoom + 0.05;
  const atMaxZoom = currentZoom >= MAX_MAP_ZOOM - 0.05;

  const handleZoomIn = () => {
    if (!map || atMaxZoom) return;
    const current = map.getZoom() ?? minZoom;
    map.setZoom(Math.min(MAX_MAP_ZOOM, current + 1));
  };

  const handleZoomOut = () => {
    if (!map || atMinZoom) return;
    const current = map.getZoom() ?? minZoom;
    map.setZoom(Math.max(minZoom, current - 1));
  };

  return (
    <div
      id="order-map-zoom-controls"
      className="absolute right-3 top-1/2 -translate-y-1/2 z-10 flex flex-col bg-white border border-slate-600/80 rounded-xl shadow-xs overflow-hidden"
    >
      <button
        type="button"
        onClick={handleZoomIn}
        disabled={atMaxZoom}
        aria-label="Zoom in"
        className="w-8 h-9 flex items-center justify-center text-slate-900 hover:bg-slate-50 active:bg-slate-100 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
      >
        <Plus className="w-4 h-4 stroke-[2.25]" />
      </button>
      <button
        type="button"
        onClick={handleZoomOut}
        disabled={atMinZoom}
        aria-label="Zoom out"
        className="w-8 h-9 flex items-center justify-center text-slate-900 hover:bg-slate-50 active:bg-slate-100 transition cursor-pointer border-t border-slate-200/70 disabled:opacity-35 disabled:cursor-not-allowed"
      >
        <Minus className="w-4 h-4 stroke-[2.25]" />
      </button>
    </div>
  );
};

/** Minimal scooter icon rendered inside the white circular rider badge. */
const ScooterGlyph: React.FC = () => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className="w-4 h-4 text-slate-950"
    aria-hidden="true"
  >
    <circle cx="6.5" cy="16.5" r="2.2" />
    <circle cx="17.5" cy="16.5" r="2.2" />
    <path d="M13 6h3.2a1 1 0 0 1 .95.68l1.75 5.32H15.8l-1-3H13V6Z" />
    <path d="M5 13h7.5l2.2 3.2H9.2A3.6 3.6 0 0 0 5 13Z" />
  </svg>
);

const RouteOverlay: React.FC<{
  originAddress: string;
  destination: LatLngPoint;
  destinationKey: string;
  onBoundsLocked: (lockedMinZoom: number) => void;
}> = ({ originAddress, destination, destinationKey, onBoundsLocked }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const mapsLib = useMapsLibrary('maps');

  const [routePath, setRoutePath] = useState<LatLngPoint[]>([]);
  const solidLineRef = useRef<google.maps.Polyline | null>(null);
  const dashedLineRef = useRef<google.maps.Polyline | null>(null);
  const lastRouteKeyRef = useRef<string | null>(null);
  const inFlightRouteRef = useRef<InFlightRoute | null>(null);
  const onBoundsLockedRef = useRef(onBoundsLocked);
  onBoundsLockedRef.current = onBoundsLocked;

  useEffect(() => {
    const cleanOrigin = originAddress.trim();
    if (!cleanOrigin || !routesLib?.Route?.computeRoutes) {
      return;
    }

    const requestKey = `${cleanOrigin}=>${destinationKey}`;
    if (lastRouteKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;
    let activePromise: Promise<LatLngPoint[]>;

    if (inFlightRouteRef.current && inFlightRouteRef.current.key === requestKey) {
      activePromise = inFlightRouteRef.current.promise;
    } else {
      activePromise = routesLib.Route.computeRoutes({
        origin: cleanOrigin,
        destination: { lat: destination.lat, lng: destination.lng },
        fields: ['path'],
        travelMode: 'DRIVING' as google.maps.TravelMode,
        language: 'en',
        region: 'IN',
        internalUsageAttributionIds: ATTRIBUTION_IDS,
      }).then(({ routes }) => {
        const rawPath = routes?.[0]?.path || [];
        return rawPath
          .map((pt) => toLatLngPoint(pt))
          .filter((pt): pt is LatLngPoint => pt !== null);
      });
      inFlightRouteRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then((points) => {
        if (cancelled) return;
        lastRouteKeyRef.current = requestKey;
        if (inFlightRouteRef.current?.key === requestKey) {
          inFlightRouteRef.current = null;
        }
        setRoutePath(points);
      })
      .catch(() => {
        if (cancelled) return;
        lastRouteKeyRef.current = requestKey;
        if (inFlightRouteRef.current?.key === requestKey) {
          inFlightRouteRef.current = null;
        }
        setRoutePath([]);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, originAddress, destinationKey, destination.lat, destination.lng]);

  useEffect(() => {
    if (!map || !mapsLib?.Polyline) return;

    solidLineRef.current?.setMap(null);
    dashedLineRef.current?.setMap(null);
    solidLineRef.current = null;
    dashedLineRef.current = null;

    if (routePath.length < 2) return;

    const splitIndex = Math.max(1, Math.min(routePath.length - 1, Math.floor(routePath.length * 0.25)));
    const completedSegment = routePath.slice(0, splitIndex + 1);
    const remainingSegment = routePath.slice(splitIndex);

    solidLineRef.current = new mapsLib.Polyline({
      map,
      path: completedSegment,
      strokeColor: ROUTE_COLOR,
      strokeOpacity: 1,
      strokeWeight: 3.5,
      geodesic: true,
      zIndex: 2,
    });

    dashedLineRef.current = new mapsLib.Polyline({
      map,
      path: remainingSegment,
      strokeColor: ROUTE_COLOR,
      strokeOpacity: 0,
      strokeWeight: 3.5,
      geodesic: true,
      icons: [
        {
          icon: {
            path: 'M 0,-1 0,1',
            strokeOpacity: 1,
            strokeColor: ROUTE_COLOR,
            strokeWeight: 3,
            scale: 3,
          },
          offset: '0',
          repeat: '12px',
        },
      ],
      zIndex: 1,
    });

    let idleListener: google.maps.MapsEventListener | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let rafId: number | null = null;

    const fitAndLockRouteBounds = (forceRefit: boolean) => {
      if (typeof google === 'undefined' || !google.maps?.LatLngBounds) return;
      const bounds = new google.maps.LatLngBounds();
      routePath.forEach((pt) => bounds.extend(pt));
      const paddedBounds = buildPaddedBounds(routePath, 0.15, 0.002);

      // Clear any previous tight restriction before fitting the full warehouse-to-customer route.
      map.setOptions({ minZoom: 3, maxZoom: MAX_MAP_ZOOM, restriction: null });

      if (forceRefit) {
        map.fitBounds(bounds, { top: 28, right: 56, bottom: 28, left: 28 });
      }

      idleListener?.remove();
      idleListener = google.maps.event.addListenerOnce(map, 'idle', () => {
        const fittedZoom = map.getZoom();
        const rawZoom =
          typeof fittedZoom === 'number' && Number.isFinite(fittedZoom)
            ? fittedZoom
            : DEFAULT_FALLBACK_MIN_ZOOM;
        // Ensure user can always zoom in at least one step even for very short routes.
        const lockedZoom = Math.min(MAX_MAP_ZOOM - 1, Math.max(3, rawZoom));

        map.setOptions({
          minZoom: lockedZoom,
          maxZoom: MAX_MAP_ZOOM,
          restriction: {
            latLngBounds: paddedBounds,
            strictBounds: false,
          },
        });
        onBoundsLockedRef.current(lockedZoom);
      });
    };

    fitAndLockRouteBounds(true);

    const mapDiv = map.getDiv?.();
    if (mapDiv && typeof ResizeObserver !== 'undefined') {
      let lastWidth = mapDiv.clientWidth;
      let lastHeight = mapDiv.clientHeight;
      resizeObserver = new ResizeObserver(() => {
        const nextWidth = mapDiv.clientWidth;
        const nextHeight = mapDiv.clientHeight;
        if (nextWidth === lastWidth && nextHeight === lastHeight) return;
        lastWidth = nextWidth;
        lastHeight = nextHeight;
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          fitAndLockRouteBounds(true);
        });
      });
      resizeObserver.observe(mapDiv);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      idleListener?.remove();
      solidLineRef.current?.setMap(null);
      dashedLineRef.current?.setMap(null);
      solidLineRef.current = null;
      dashedLineRef.current = null;
    };
  }, [map, mapsLib, routePath]);

  if (routePath.length < 2) return null;

  const originPoint = routePath[0];
  const splitIndex = Math.max(1, Math.min(routePath.length - 1, Math.floor(routePath.length * 0.25)));
  const riderPoint = routePath[splitIndex];

  return (
    <>
      <AdvancedMarker position={originPoint} title="Dispatch Hub">
        <div className="w-3.5 h-3.5 rounded-full bg-[#F95738] ring-2 ring-white/80 shadow-xs" />
      </AdvancedMarker>

      <AdvancedMarker position={riderPoint} title="Rider on route" zIndex={20}>
        <div className="w-7 h-7 rounded-full bg-white border border-slate-200/90 shadow-sm flex items-center justify-center">
          <ScooterGlyph />
        </div>
      </AdvancedMarker>
    </>
  );
};

const MapViewportContent: React.FC<{
  addressQuery: string;
  originAddress: string;
  recipientName: string;
  onStatusChange: (state: {
    status: 'loading' | 'ready' | 'unavailable';
    place: ResolvedPlace | null;
    errorText: string | null;
  }) => void;
}> = ({ addressQuery, originAddress, recipientName, onStatusChange }) => {
  const placesLib = useMapsLibrary('places');
  const [resolvedPlace, setResolvedPlace] = useState<ResolvedPlace | null>(null);
  const [lockedMinZoom, setLockedMinZoom] = useState<number>(DEFAULT_FALLBACK_MIN_ZOOM);
  const [infoOpen, setInfoOpen] = useState(false);
  const [markerRef, marker] = useAdvancedMarkerRef();

  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<InFlightSearch | null>(null);

  useEffect(() => {
    const requestKey = addressQuery.trim();
    if (!requestKey) {
      onStatusChangeRef.current({
        status: 'unavailable',
        place: null,
        errorText: 'No delivery address provided for this order.',
      });
      return;
    }

    if (!placesLib?.Place?.searchByText) {
      return;
    }

    // Do not re-request or auto-retry an address that has already settled.
    if (lastFetchedKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;
    onStatusChangeRef.current({ status: 'loading', place: null, errorText: null });

    let activePromise: Promise<ResolvedPlace | null>;
    if (inFlightRef.current && inFlightRef.current.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      activePromise = placesLib.Place.searchByText({
        textQuery: requestKey,
        fields: ['location', 'displayName', 'formattedAddress'],
        maxResultCount: 1,
        language: 'en',
        region: 'IN',
        internalUsageAttributionIds: ATTRIBUTION_IDS,
      }).then(({ places }) => {
        const match = places?.[0];
        const point = toLatLngPoint(match?.location);
        if (!point) return null;
        return {
          lat: point.lat,
          lng: point.lng,
          displayName: match?.displayName || recipientName || 'Delivery Destination',
          formattedAddress: match?.formattedAddress || requestKey,
        };
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then((place) => {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        if (!place) {
          setResolvedPlace(null);
          onStatusChangeRef.current({
            status: 'unavailable',
            place: null,
            errorText: 'Map pin could not be matched to this address.',
          });
          return;
        }
        setResolvedPlace(place);
        onStatusChangeRef.current({
          status: 'ready',
          place,
          errorText: null,
        });
      })
      .catch(() => {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        setResolvedPlace(null);
        onStatusChangeRef.current({
          status: 'unavailable',
          place: null,
          errorText: 'Map preview is temporarily unavailable.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, addressQuery, recipientName]);

  if (!resolvedPlace) {
    return null;
  }

  const destinationKey = `${resolvedPlace.lat.toFixed(5)},${resolvedPlace.lng.toFixed(5)}`;
  const fallbackRestrictionBounds = buildPaddedBounds(
    [{ lat: resolvedPlace.lat, lng: resolvedPlace.lng }],
    0,
    0.012
  );

  return (
    <div className="relative w-full h-full">
      <GoogleMap
        mapId={MAPS_MAP_ID}
        colorScheme="LIGHT"
        defaultCenter={{ lat: resolvedPlace.lat, lng: resolvedPlace.lng }}
        defaultZoom={15}
        minZoom={lockedMinZoom}
        maxZoom={MAX_MAP_ZOOM}
        restriction={
          originAddress.trim()
            ? undefined
            : { latLngBounds: fallbackRestrictionBounds, strictBounds: false }
        }
        gestureHandling="greedy"
        disableDefaultUI
        zoomControl={false}
        clickableIcons={false}
        internalUsageAttributionIds={ATTRIBUTION_IDS}
        className="w-full h-full"
      >
        {originAddress.trim() && (
          <RouteOverlay
            originAddress={originAddress}
            destination={{ lat: resolvedPlace.lat, lng: resolvedPlace.lng }}
            destinationKey={destinationKey}
            onBoundsLocked={setLockedMinZoom}
          />
        )}

        <AdvancedMarker
          ref={markerRef}
          position={{ lat: resolvedPlace.lat, lng: resolvedPlace.lng }}
          onClick={() => setInfoOpen((open) => !open)}
          title={resolvedPlace.displayName}
          zIndex={10}
        >
          <div className="w-3.5 h-3.5 rounded-full bg-[#F95738] ring-2 ring-white/80 shadow-xs" />
        </AdvancedMarker>

        {infoOpen && marker && (
          <InfoWindow
            anchor={marker}
            maxWidth={220}
            onCloseClick={() => setInfoOpen(false)}
          >
            <div className="text-xs text-slate-800 space-y-0.5 pr-1">
              <p className="font-semibold text-slate-900 leading-snug">
                {recipientName || resolvedPlace.displayName}
              </p>
              <p className="text-[11px] text-slate-600 leading-snug">
                {resolvedPlace.formattedAddress}
              </p>
            </div>
          </InfoWindow>
        )}

        <MinimalZoomControls minZoom={lockedMinZoom} />
      </GoogleMap>
    </div>
  );
};

export const OrderTrackingMap: React.FC<OrderTrackingMapProps> = ({
  address,
  recipientName,
  shortLocation,
  hubLabel,
  originAddress,
}) => {
  const cleanAddress = address.trim();
  const cleanOrigin = (originAddress || hubLabel || '').trim();
  const displayRecipient = (recipientName || 'Delivery Destination').trim();
  const [mapState, setMapState] = useState<{
    status: 'loading' | 'ready' | 'unavailable';
    place: ResolvedPlace | null;
    errorText: string | null;
  }>({
    status: MAPS_API_KEY && cleanAddress ? 'loading' : 'unavailable',
    place: null,
    errorText: !MAPS_API_KEY
      ? 'Map preview is not configured for this environment.'
      : !cleanAddress
      ? 'No delivery address provided for this order.'
      : null,
  });

  useEffect(() => {
    if (!MAPS_API_KEY) {
      setMapState({
        status: 'unavailable',
        place: null,
        errorText: 'Map preview is not configured for this environment.',
      });
      return;
    }
    if (!cleanAddress) {
      setMapState({
        status: 'unavailable',
        place: null,
        errorText: 'No delivery address provided for this order.',
      });
      return;
    }
    setMapState({ status: 'loading', place: null, errorText: null });
  }, [cleanAddress]);

  return (
    <div
      id="order-tracking-map-card"
      className="rounded-2xl border border-slate-200/80 bg-slate-50 overflow-hidden shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
    >
      <div className="relative w-full h-52 sm:h-64 lg:h-72 xl:h-80 bg-slate-100">
        {MAPS_API_KEY && cleanAddress ? (
          <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
            <MapViewportContent
              key={`${cleanOrigin}=>${cleanAddress}`}
              addressQuery={cleanAddress}
              originAddress={cleanOrigin}
              recipientName={displayRecipient}
              onStatusChange={setMapState}
            />
          </APIProvider>
        ) : null}

        {mapState.status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-100/95 px-4 text-center">
            <Loader2 className="w-5 h-5 text-[#F95738] animate-spin" />
            <p className="text-xs font-medium text-slate-600">
              Locating delivery address on map...
            </p>
          </div>
        )}

        {mapState.status === 'unavailable' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-50 px-5 text-center">
            <div className="w-10 h-10 rounded-full bg-[#F95738]/10 text-[#F95738] flex items-center justify-center">
              <MapPin className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-slate-800 max-w-[260px] leading-snug">
              {shortLocation || cleanAddress || 'Delivery address unavailable'}
            </p>
            {mapState.errorText && (
              <p className="text-[11px] text-slate-500 max-w-[260px] leading-snug">
                {mapState.errorText}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
