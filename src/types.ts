// Partial types for the Places API Details response (Public Preview).
// Shapes follow https://docs.mapbox.com/api/search/places/ as read on 2026-12-29.
// The contract may change without notice, so every field is optional except the id.

export interface RoutablePoint {
  name: 'driving' | 'walking' | (string & {});
  latitude: number;
  longitude: number;
}

export interface Place {
  mapbox_id: string;
  name?: string;
  full_address?: string;
  brand?: string | null;
  primary_category?: string;
  categories?: string[];
  /** OSM-style string, e.g. "Mo-Fr 09:00-17:00; Sa 10:00-14:00". */
  opening_hours?: string;
  permanently_closed?: boolean | null;
  phone?: string;
  website?: string;
  status?: 'active' | 'inactive';
  coordinates?: {
    latitude: number;
    longitude: number;
    source?: 'poi' | 'calculated';
    routable_points?: RoutablePoint[];
  };
  /** Not in the documented schema; seen in responses. */
  building?: {
    mapbox_id?: string;
    osm_building_id?: string;
    /** The building's feature id in Mapbox Standard, as a string. */
    mapbox_standard_id?: string | number;
  } | null;
  attributes?: Record<string, unknown> & { price_level?: string };
  photos?: { url: string; width?: number | null; height?: number | null; source?: string }[];
  telemetry?: {
    /** mon..sun, 24 hourly values 0-100 in the place's local time. */
    activity_score?: Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', number[]>>;
    /** Not in the documented schema; seen in examples. */
    tags?: { timezone?: string } & Record<string, unknown>;
  };
  score?: { closed?: number | null; reality?: number | null; popularity?: number | null };
}

/** Properties of a feature in mapbox.mapbox-poi-v3 / poi_label. */
export interface PoiProperties {
  mapbox_id?: string;
  name?: string;
  name_en?: string;
  category?: string;
  sub_category?: string;
  /** Standard `poi` featureset fields (poi-v3 tiles use `category`). */
  class?: string;
  group?: string;
  icon?: string;
  maki?: string;
  brand?: string;
  filterrank?: number;
  [key: string]: unknown;
}
