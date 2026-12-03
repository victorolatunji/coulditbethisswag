// Cities offered as you type in "Deliver to". A starter list of major
// cities; swap for a places service (e.g. Google Places) when we go live.
export const CITIES = [
  "Toronto, CA", "Montreal, CA", "Vancouver, CA", "Calgary, CA", "Ottawa, CA", "Edmonton, CA", "Mississauga, CA", "Winnipeg, CA",
  "New York, US", "Los Angeles, US", "Chicago, US", "Houston, US", "Miami, US", "Atlanta, US", "San Francisco, US", "Seattle, US",
  "Boston, US", "Washington DC, US", "Dallas, US", "Philadelphia, US", "Las Vegas, US", "Detroit, US", "Phoenix, US", "Portland, US",
  "Mexico City, MX", "São Paulo, BR", "Rio de Janeiro, BR", "Buenos Aires, AR", "Bogotá, CO", "Lima, PE", "Santiago, CL",
  "London, GB", "Manchester, GB", "Birmingham, GB", "Glasgow, GB", "Edinburgh, GB", "Liverpool, GB", "Dublin, IE",
  "Paris, FR", "Lyon, FR", "Marseille, FR", "Berlin, DE", "Munich, DE", "Hamburg, DE", "Frankfurt, DE", "Amsterdam, NL",
  "Rotterdam, NL", "Brussels, BE", "Antwerp, BE", "Madrid, ES", "Barcelona, ES", "Lisbon, PT", "Porto, PT", "Milan, IT",
  "Rome, IT", "Florence, IT", "Zurich, CH", "Geneva, CH", "Vienna, AT", "Copenhagen, DK", "Stockholm, SE", "Oslo, NO",
  "Helsinki, FI", "Warsaw, PL", "Prague, CZ", "Budapest, HU", "Athens, GR", "Istanbul, TR",
  "Lagos, NG", "Abuja, NG", "Port Harcourt, NG", "Ibadan, NG", "Accra, GH", "Nairobi, KE", "Johannesburg, ZA", "Cape Town, ZA",
  "Cairo, EG", "Casablanca, MA", "Kigali, RW", "Addis Ababa, ET",
  "Dubai, AE", "Abu Dhabi, AE", "Doha, QA", "Riyadh, SA", "Jeddah, SA", "Tel Aviv, IL",
  "Tokyo, JP", "Osaka, JP", "Kyoto, JP", "Seoul, KR", "Busan, KR", "Shanghai, CN", "Beijing, CN", "Shenzhen, CN",
  "Hong Kong, HK", "Taipei, TW", "Singapore, SG", "Bangkok, TH", "Kuala Lumpur, MY", "Jakarta, ID", "Manila, PH",
  "Ho Chi Minh City, VN", "Mumbai, IN", "Delhi, IN", "Bangalore, IN",
  "Sydney, AU", "Melbourne, AU", "Brisbane, AU", "Perth, AU", "Auckland, NZ",
];

// Best matches first: city names that start with what you typed,
// then any that contain it.
export function matchCities(query: string, limit = 6) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const starts = CITIES.filter((c) => c.toLowerCase().startsWith(q));
  const contains = CITIES.filter((c) => !starts.includes(c) && c.toLowerCase().includes(q));
  return [...starts, ...contains].slice(0, limit);
}
