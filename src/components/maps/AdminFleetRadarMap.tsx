import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ZoomIn, ZoomOut, Maximize2, X, Eye } from 'lucide-react';
import { Booking, CommercialVehicle, LoadItem } from '../../types';
import { GUWAHATI_DEFAULT_CENTER, OSM_TILE_ATTRIBUTION, OSM_TILE_URL } from '../../services/osmMapService';
import type { LiveAdminTripRow } from '../../services/zuggiOpsClient';

interface AdminFleetRadarMapProps {
  vehicles: CommercialVehicle[];
  loads: LoadItem[];
  bookings: Booking[];
  liveTrips?: LiveAdminTripRow[];
  isActive?: boolean;
  onUnblockVehicle: (vehicleId: string) => void;
  onRequestBlockVehicle: (vehicle: CommercialVehicle) => void;
  onRequestBlockLoad: (load: LoadItem) => void;
  onOpenLiveTrack: (booking: Booking) => void;
  onInspectLoad?: (load: LoadItem) => void;
  onInspectDriver?: (driverId: string) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeRadarPin(glyph: string, bg: string, borderColor: string, label?: string): L.DivIcon {
  const safeLabel = label ? escapeHtml(label.slice(0, 16)) : '';
  return L.divIcon({
    className: 'zuggi-admin-radar-pin',
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);pointer-events:auto;">
        ${
          safeLabel
            ? `<div style="background:#171318;color:#fff;font-size:9px;font-weight:800;padding:2px 6px;border-radius:9999px;white-space:nowrap;margin-bottom:2px;box-shadow:0 2px 5px rgba(0,0,0,0.3);font-family:ui-monospace,monospace;">${safeLabel}</div>`
            : ''
        }
        <div style="width:28px;height:28px;border-radius:9999px;background:${bg};border:2.5px solid ${borderColor};box-shadow:0 3px 10px rgba(0,0,0,0.32);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:900;">
          ${escapeHtml(glyph)}
        </div>
      </div>
    `,
    iconSize: [28, 28],
    iconAnchor: [0, 0]
  });
}

export const AdminFleetRadarMap: React.FC<AdminFleetRadarMapProps> = ({
  vehicles,
  loads,
  bookings,
  liveTrips = [],
  isActive = true,
  onUnblockVehicle,
  onRequestBlockVehicle,
  onRequestBlockLoad,
  onOpenLiveTrack,
  onInspectLoad,
  onInspectDriver
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [selectedVehicle, setSelectedVehicle] = useState<CommercialVehicle | null>(null);
  const [selectedLoad, setSelectedLoad] = useState<LoadItem | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<LiveAdminTripRow | null>(null);

  // Initialize Leaflet OSM Map centered on Assam & Northeast Corridor
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [26.25, 92.9],
      zoom: 7,
      zoomControl: false,
      attributionControl: true
    });

    L.tileLayer(OSM_TILE_URL, {
      maxZoom: 19,
      attribution: OSM_TILE_ATTRIBUTION
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const t1 = setTimeout(() => map.invalidateSize(), 120);
    const t2 = setTimeout(() => map.invalidateSize(), 400);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.invalidateSize()) : null;
    if (resizeObserver) resizeObserver.observe(el);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Explicitly invalidate Leaflet map size whenever the Map tab becomes active
  useEffect(() => {
    if (!isActive || !mapRef.current) return;
    mapRef.current.invalidateSize();
    const timer = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 250);
    return () => clearTimeout(timer);
  }, [isActive]);

  // Render Live Trip Routes, Driver GPS Markers, Vehicles, Open Loads & Geofences
  useEffect(() => {
    const layer = layerGroupRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    layer.clearLayers();
    const plottedCoords: L.LatLngExpression[] = [];

    // 1. Active Booking Routes & Geofence Circles
    bookings
      .filter((b) =>
        ['assigned', 'en_route_pickup', 'at_pickup', 'loading', 'in_transit', 'at_destination'].includes(b.status)
      )
      .forEach((b) => {
        const hasPickup = Number.isFinite(b.pickup?.lat) && Number.isFinite(b.pickup?.lng);
        const hasDrop = Number.isFinite(b.delivery?.lat) && Number.isFinite(b.delivery?.lng);

        if (hasPickup) {
          plottedCoords.push([b.pickup.lat, b.pickup.lng]);
          L.circle([b.pickup.lat, b.pickup.lng], {
            radius: Math.max(250, b.geofenceConfig?.pickupRadiusMeters || 800),
            color: '#10B981',
            weight: 1.5,
            dashArray: '4 4',
            fillColor: '#10B981',
            fillOpacity: b.geofenceState?.insidePickup ? 0.22 : 0.1
          }).addTo(layer);
        }
        if (hasDrop) {
          plottedCoords.push([b.delivery.lat, b.delivery.lng]);
          L.circle([b.delivery.lat, b.delivery.lng], {
            radius: Math.max(250, b.geofenceConfig?.deliveryRadiusMeters || 500),
            color: '#E83E83',
            weight: 1.5,
            dashArray: '4 4',
            fillColor: '#E83E83',
            fillOpacity: b.geofenceState?.insideDelivery ? 0.22 : 0.1
          }).addTo(layer);
        }
        if (hasPickup && hasDrop) {
          L.polyline(
            [
              [b.pickup.lat, b.pickup.lng],
              [b.delivery.lat, b.delivery.lng]
            ],
            {
              color: '#10B981',
              weight: 3,
              opacity: 0.78,
              dashArray: '8 6'
            }
          ).addTo(layer);
        }
      });

    // 2. Live Trips from zuggi_trips (Real Driver GPS Pings + Route Polylines)
    liveTrips.forEach((trip) => {
      const hasPickup = typeof trip.pickupLat === 'number' && typeof trip.pickupLng === 'number';
      const hasDrop = typeof trip.dropLat === 'number' && typeof trip.dropLng === 'number';
      const hasLive = typeof trip.latestLat === 'number' && typeof trip.latestLng === 'number';

      if (hasPickup && hasDrop) {
        L.polyline(
          [
            [trip.pickupLat!, trip.pickupLng!],
            [trip.dropLat!, trip.dropLng!]
          ],
          {
            color: '#E83E83',
            weight: 3,
            opacity: 0.8,
            dashArray: '6 6'
          }
        ).addTo(layer);
      }

      const driverLat = hasLive ? trip.latestLat! : hasPickup ? trip.pickupLat! : null;
      const driverLng = hasLive ? trip.latestLng! : hasPickup ? trip.pickupLng! : null;
      if (driverLat !== null && driverLng !== null) {
        plottedCoords.push([driverLat, driverLng]);
        const marker = L.marker([driverLat, driverLng], {
          icon: makeRadarPin('G', '#0F766E', '#FFFFFF', trip.vehicleReg || trip.driverName)
        }).addTo(layer);

        marker.on('click', () => {
          setSelectedVehicle(null);
          setSelectedLoad(null);
          setSelectedTrip(trip);
        });
      }
    });

    // 3. Commercial Vehicle Pins
    vehicles.forEach((v) => {
      const pos = v.currentLocation || GUWAHATI_DEFAULT_CENTER;
      if (!Number.isFinite(pos.lat) || !Number.isFinite(pos.lng)) return;
      plottedCoords.push([pos.lat, pos.lng]);
      const bg = v.isBlocked
        ? '#DC3545'
        : !v.isOnline
        ? '#6B7280'
        : v.isAvailable
        ? '#16A36A'
        : '#E9A23B';

      const marker = L.marker([pos.lat, pos.lng], {
        icon: makeRadarPin('T', bg, '#171318', v.registrationNumber)
      }).addTo(layer);

      marker.on('click', () => {
        setSelectedLoad(null);
        setSelectedTrip(null);
        setSelectedVehicle(v);
      });
    });

    // 4. Active / Open Load Pickup-Drop Routes & Pins
    loads
      .filter((l) => l.status !== 'completed' && l.status !== 'cancelled')
      .forEach((l) => {
        const hasPickup = Number.isFinite(l.pickup?.lat) && Number.isFinite(l.pickup?.lng);
        const hasDrop = Number.isFinite(l.delivery?.lat) && Number.isFinite(l.delivery?.lng);

        if (hasPickup && hasDrop) {
          L.polyline(
            [
              [l.pickup.lat, l.pickup.lng],
              [l.delivery.lat, l.delivery.lng]
            ],
            {
              color: l.isBlocked ? '#DC3545' : '#6366F1',
              weight: 2.25,
              opacity: 0.6,
              dashArray: '5 7'
            }
          ).addTo(layer);

          L.circleMarker([l.delivery.lat, l.delivery.lng], {
            radius: 5,
            color: '#171318',
            weight: 1.5,
            fillColor: '#6366F1',
            fillOpacity: 0.9
          })
            .bindTooltip(`Drop: ${escapeHtml(l.delivery.city)}`, { direction: 'top' })
            .addTo(layer);
        }

        if (hasPickup) {
          plottedCoords.push([l.pickup.lat, l.pickup.lng]);
          const marker = L.marker([l.pickup.lat, l.pickup.lng], {
            icon: makeRadarPin('L', l.isBlocked ? '#DC3545' : '#E83E83', '#FFFFFF', l.pickup.city)
          }).addTo(layer);

          marker.on('click', () => {
            setSelectedVehicle(null);
            setSelectedTrip(null);
            setSelectedLoad(l);
          });
        }
      });

    if (plottedCoords.length >= 2) {
      try {
        const bounds = L.latLngBounds(plottedCoords);
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [36, 36], maxZoom: 11 });
        }
      } catch {
        // Fallback to Assam corridor center
      }
    }
  }, [vehicles, loads, bookings, liveTrips]);

  const handleResetView = () => {
    mapRef.current?.setView([26.25, 92.9], 7, { animate: true });
    mapRef.current?.invalidateSize();
  };

  return (
    <div className="relative w-full h-[500px] rounded-xl overflow-hidden bg-[#E8EEF4] border border-[#E6DCE4]">
      <div ref={containerRef} className="w-full h-[500px] z-0" />

      {/* Map Legend */}
      <div className="absolute left-3 bottom-3 z-[400] bg-white/95 backdrop-blur-xs border border-gray-200 rounded-xl px-3 py-2 text-[10px] font-bold text-[#171318] shadow-md flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#0F766E]" /> Live GPS Trip
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#16A36A]" /> Available Truck
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#E83E83]" /> Active Load Pickup
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-0.5 bg-[#6366F1]" /> Pickup → Drop Route
        </span>
      </div>

      {/* Map Controls */}
      <div className="absolute right-3 bottom-4 z-[400] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          className="w-8 h-8 rounded-lg bg-white/95 hover:bg-white border border-gray-300 flex items-center justify-center text-[#171318] shadow-md cursor-pointer"
          title="Zoom In"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          className="w-8 h-8 rounded-lg bg-white/95 hover:bg-white border border-gray-300 flex items-center justify-center text-[#171318] shadow-md cursor-pointer"
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleResetView}
          className="w-8 h-8 rounded-lg bg-white/95 hover:bg-white border border-gray-300 flex items-center justify-center text-[#171318] shadow-md cursor-pointer"
          title="Reset Assam & NE View"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Selected Live Trip Inspection Card */}
      {selectedTrip && (
        <div className="absolute top-3 left-3 z-[420] bg-white rounded-2xl border border-gray-200 shadow-xl p-3.5 text-xs space-y-1.5 max-w-[280px]">
          <div className="flex items-center justify-between gap-2">
            <div className="font-mono font-black text-sm text-[#0F766E]">
              {selectedTrip.vehicleReg || `#${selectedTrip.bookingId.slice(-6)}`}
            </div>
            <button
              type="button"
              onClick={() => setSelectedTrip(null)}
              className="p-1 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="font-bold text-[#171318]">
            {selectedTrip.pickupCity} → {selectedTrip.deliveryCity}
          </div>
          <div className="text-gray-600">
            Driver: <strong>{selectedTrip.driverName}</strong> ({selectedTrip.driverPhone})
          </div>
          <div className="font-mono text-[11px] text-gray-500 uppercase">
            Status: {selectedTrip.status} · PIN: {selectedTrip.deliveryPodPin || '—'}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {onInspectDriver && selectedTrip.driverId && (
              <button
                type="button"
                onClick={() => {
                  onInspectDriver(selectedTrip.driverId);
                  setSelectedTrip(null);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#171318] text-white font-bold flex items-center gap-1 cursor-pointer"
              >
                <Eye className="w-3 h-3" /> Driver Details
              </button>
            )}
            {onInspectLoad && selectedTrip.loadId && (
              <button
                type="button"
                onClick={() => {
                  const found = loads.find((l) => l.id === selectedTrip.loadId);
                  if (found) onInspectLoad(found);
                  setSelectedTrip(null);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#E83E83] text-white font-bold cursor-pointer"
              >
                Load Details
              </button>
            )}
          </div>
        </div>
      )}

      {/* Selected Vehicle Inspection Card */}
      {selectedVehicle && (
        <div className="absolute top-3 left-3 z-[420] bg-white rounded-2xl border border-gray-200 shadow-xl p-3.5 text-xs space-y-1.5 max-w-[270px]">
          <div className="flex items-center justify-between gap-2">
            <div className="font-mono font-black text-sm text-[#171318]">
              {selectedVehicle.registrationNumber}
            </div>
            <button
              type="button"
              onClick={() => setSelectedVehicle(null)}
              className="p-1 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="text-gray-600">
            {selectedVehicle.modelName} • {selectedVehicle.driverName || selectedVehicle.transporterName}
          </div>
          <div className="text-gray-500">
            {selectedVehicle.currentLocation?.address || selectedVehicle.currentLocation?.city || 'Assam Corridor'}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {onInspectDriver && (selectedVehicle.assignedDriverId || selectedVehicle.ownerId) && (
              <button
                type="button"
                onClick={() => {
                  onInspectDriver(selectedVehicle.assignedDriverId || selectedVehicle.ownerId);
                  setSelectedVehicle(null);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#171318] text-white font-bold cursor-pointer"
              >
                Driver Profile
              </button>
            )}
            {selectedVehicle.isBlocked ? (
              <button
                type="button"
                onClick={() => {
                  onUnblockVehicle(selectedVehicle.id);
                  setSelectedVehicle(null);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#16A36A] text-white font-bold cursor-pointer"
              >
                Unblock Truck
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onRequestBlockVehicle(selectedVehicle);
                  setSelectedVehicle(null);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#DC3545] text-white font-bold cursor-pointer"
              >
                Edit / Block
              </button>
            )}
          </div>
        </div>
      )}

      {/* Selected Load Inspection Card */}
      {selectedLoad && (
        <div className="absolute top-3 left-3 z-[420] bg-white rounded-2xl border border-gray-200 shadow-xl p-3.5 text-xs space-y-1.5 max-w-[280px]">
          <div className="flex items-center justify-between gap-2">
            <div className="font-mono font-bold text-[#E83E83]">#{selectedLoad.id}</div>
            <button
              type="button"
              onClick={() => setSelectedLoad(null)}
              className="p-1 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="font-bold text-[#171318]">
            {selectedLoad.pickup.city} → {selectedLoad.delivery.city}
          </div>
          <div className="text-gray-600 line-clamp-2">{selectedLoad.goodsDescription}</div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {onInspectLoad && (
              <button
                type="button"
                onClick={() => {
                  onInspectLoad(selectedLoad);
                  setSelectedLoad(null);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#E83E83] text-white font-bold cursor-pointer"
              >
                Full Load Details
              </button>
            )}
            {selectedLoad.assignedBookingId && (
              <button
                type="button"
                onClick={() => {
                  const b = bookings.find((bk) => bk.id === selectedLoad.assignedBookingId);
                  if (b) onOpenLiveTrack(b);
                  setSelectedLoad(null);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#171318] text-white font-bold cursor-pointer"
              >
                Edit Booking
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onRequestBlockLoad(selectedLoad);
                setSelectedLoad(null);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#DC3545] text-white font-bold cursor-pointer"
            >
              Edit Load
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
