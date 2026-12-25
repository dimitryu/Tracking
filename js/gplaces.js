// Google Places API (New): text search and conversion of a result into a saved-place card.
const FOOD = /^(restaurant|cafe|coffee_shop|bar|pub|bakery|meal_takeaway|meal_delivery|food|fast_food_restaurant|ice_cream_shop|pizza_restaurant|wine_bar|food_court|.*_restaurant)$/;
const STAY = /^(lodging|hotel|hostel|motel|resort_hotel|guest_house|bed_and_breakfast|inn|apartment_hotel|extended_stay_hotel|cottage|campground|farmstay)$/;
export const FIELDS = 'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.primaryType,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri,places.regularOpeningHours.weekdayDescriptions,places.photos.name,places.addressComponents,places.rating,places.userRatingCount';

// restaurant | hotel | attraction, from the Google place types (primary type first).
export function kindFromTypes(types = [], primary = '') {
  const all = [primary, ...types].filter(Boolean);
  for (const x of all) { if (STAY.test(x)) return 'hotel'; if (FOOD.test(x)) return 'restaurant'; }
  return 'attraction';
}

const comp = (p, type) => (p.addressComponents || []).find((c) => (c.types || []).includes(type))?.longText || '';

// A Google place -> fields of a saved place (strings; the app stores everything as text).
export function toCard(p) {
  const type = kindFromTypes(p.types, p.primaryType);
  return {
    type,
    name: p.displayName?.text || '',
    address: p.formattedAddress || '',
    city: comp(p, 'locality') || comp(p, 'postal_town') || comp(p, 'administrative_area_level_2') || comp(p, 'administrative_area_level_1'),
    country: comp(p, 'country'),
    phone: p.internationalPhoneNumber || p.nationalPhoneNumber || '',
    url: p.websiteUri || '',
    hours: (p.regularOpeningHours?.weekdayDescriptions || []).join('\n'),
    lat: p.location?.latitude ?? '',
    lon: p.location?.longitude ?? '',
    gplace: p.id || '',
  };
}

// Link that shows the place itself on Google Maps (by place id when known).
export function mapsShowUrl(it) {
  const q = encodeURIComponent([it.name, it.address || it.city, it.country].filter(Boolean).join(' ') || [it.lat, it.lon].join(','));
  return `https://www.google.com/maps/search/?api=1&query=${q}${it.gplace ? '&query_place_id=' + encodeURIComponent(it.gplace) : ''}`;
}

export async function searchPlaces(key, query, lang = 'en') {
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS },
    body: JSON.stringify({ textQuery: query, languageCode: lang, pageSize: 8 }),
  });
  if (!res.ok) { const e = new Error('places_' + res.status); e.status = res.status; throw e; }
  return (await res.json()).places || [];
}

// First photo of the place as a plain https image link (no key inside the link).
export async function placePhoto(key, p) {
  const n = p.photos?.[0]?.name;
  if (!n) return '';
  try {
    const r = await fetch(`https://places.googleapis.com/v1/${n}/media?maxWidthPx=800&skipHttpRedirect=true&key=${encodeURIComponent(key)}`);
    const u = r.ok ? (await r.json()).photoUri : '';
    return typeof u === 'string' && u.startsWith('https://') ? u : '';
  } catch { return ''; }
}
