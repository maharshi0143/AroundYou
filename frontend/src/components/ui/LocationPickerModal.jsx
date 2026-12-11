import { useEffect, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { MagnifyingGlass, Crosshair, MapPin } from '@phosphor-icons/react'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow })

function ClickToPin({ onPick }) {
  useMapEvents({ click(e) { onPick([e.latlng.lat, e.latlng.lng]) } })
  return null
}

function Recenter({ center, zoom }) {
  const map = useMap()
  useEffect(() => {
    if (!center) return
    map.setView(center, zoom ?? map.getZoom(), { animate: true })
  }, [center, zoom, map])
  return null
}

function normalizeResults(items) {
  return (Array.isArray(items) ? items : [])
    .map((item) => {
      const lat = Number(item.lat)
      const lng = Number(item.lon)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
      return {
        id: String(item.place_id || `${lat},${lng},${item.display_name || ''}`),
        name: item.name || (item.display_name ? item.display_name.split(',')[0] : 'Selected place'),
        displayName: item.display_name || 'Unnamed location',
        lat,
        lng,
      }
    })
    .filter(Boolean)
}

function PickerBody({ initial, onClose, onConfirm, cityLabel }) {
  const fallback = [20.5937, 78.9629]
  const start = (Array.isArray(initial) && initial.length === 2 && initial.every(Number.isFinite)) ? initial : fallback
  const [pos, setPos] = useState(start)
  const [mapFocus, setMapFocus] = useState({ center: start, zoom: 13 })
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [hasSearched, setHasSearched] = useState(false)
  const requestIdRef = useRef(0)

  const pickPosition = (next, zoom = 15) => {
    setPos(next)
    setMapFocus({ center: next, zoom })
  }

  const runSearch = async () => {
    const trimmed = query.trim()
    if (!trimmed) {
      setResults([])
      setHasSearched(false)
      setSearchError('')
      return
    }
    const requestId = ++requestIdRef.current
    setSearching(true)
    setSearchError('')
    setHasSearched(true)
    try {
      const searchTerm = cityLabel && !trimmed.toLowerCase().includes(cityLabel.toLowerCase())
        ? `${trimmed}, ${cityLabel}`
        : trimmed
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(searchTerm)}`
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
      })
      if (!res.ok) throw new Error('search_failed')
      const data = await res.json()
      if (requestId !== requestIdRef.current) return
      setResults(normalizeResults(data))
    } catch {
      if (requestId !== requestIdRef.current) return
      setResults([])
      setSearchError('Could not search locations right now. Please try again.')
    } finally {
      if (requestId === requestIdRef.current) setSearching(false)
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Pin location on map">
      <div className="modal-card map-modal">
        <div className="modal-head">
          <div>
            <p className="eyebrow" style={{ margin: 0 }}>Location</p>
            <h2 style={{ margin: '6px 0 0', fontFamily: 'var(--font-display)', fontSize: '1.6rem' }}>Pin the exact spot</h2>
            <p style={{ margin: '6px 0 0', color: 'var(--color-ink-muted)', fontSize: '.92rem' }}>
              Search for a place or click the map to drop the pin{cityLabel ? ` in ${cityLabel}` : ''}. Drag the pin to fine-tune. The exact spot is shared only with approved participants.
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
        </div>

        <div className="map-search">
          <label className="map-search-label" htmlFor="map-place-search">Search a place</label>
          <div className="map-search-row">
            <div className="map-search-input-wrap">
              <MagnifyingGlass size={18} className="map-search-icon" />
              <input
                id="map-place-search"
                className="input map-search-input"
                type="text"
                value={query}
                placeholder={cityLabel ? `Search in ${cityLabel} (e.g. cafe, park, landmark)` : 'Search for a place, landmark, or address'}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch() } }}
              />
            </div>
            <button type="button" className="btn btn-primary btn-sm map-search-btn" onClick={runSearch} disabled={searching}>
              {searching ? 'Searching…' : 'Search'}
            </button>
          </div>
          {searchError && <p className="field-error" style={{ marginTop: 8 }}>{searchError}</p>}
          {!searchError && hasSearched && !searching && results.length === 0 && (
            <p className="map-search-empty">No places found. Try a different name or click the map to pin manually.</p>
          )}
          {results.length > 0 && (
            <ul className="map-search-results" role="listbox" aria-label="Search results">
              {results.map((result) => (
                <li key={result.id}>
                  <button
                    type="button"
                    className="map-search-result"
                    onClick={() => { pickPosition([result.lat, result.lng], 16); setResults([]); setHasSearched(false); setQuery(result.name) }}
                  >
                    <MapPin size={16} weight="duotone" className="map-search-result-icon" />
                    <span className="map-search-result-text">
                      <span className="map-search-result-name">{result.name}</span>
                      <span className="map-search-result-meta">{result.displayName}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="map-picker-wrap">
          <MapContainer center={mapFocus.center} zoom={mapFocus.zoom} scrollWheelZoom className="map-picker">
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <ClickToPin onPick={(next) => { setPos(next); setMapFocus({ center: next, zoom: 16 }) }} />
            <Recenter center={mapFocus.center} zoom={mapFocus.zoom} />
            <Marker
              position={pos}
              draggable
              eventHandlers={{ dragend: (e) => { const ll = e.target.getLatLng(); const next = [ll.lat, ll.lng]; setPos(next); setMapFocus({ center: next, zoom: 16 }) } }}
            />
          </MapContainer>
        </div>

        <div className="map-picker-meta">
          <div className="map-coords">
            <span><strong>Lat:</strong> {pos[0].toFixed(6)}</span>
            <span><strong>Lng:</strong> {pos[1].toFixed(6)}</span>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
              if (!navigator.geolocation) return
              navigator.geolocation.getCurrentPosition((p) => { const next = [p.coords.latitude, p.coords.longitude]; setPos(next); setMapFocus({ center: next, zoom: 16 }) }, () => {}, { enableHighAccuracy: true, timeout: 8000 })
            }}><Crosshair size={15} /> Use my current location</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onConfirm(pos)}>Use this pin</button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function LocationPickerModal({ open, initial, onClose, onConfirm, cityLabel }) {
  if (!open) return null
  return <PickerBody initial={initial} onClose={onClose} onConfirm={onConfirm} cityLabel={cityLabel} />
}
