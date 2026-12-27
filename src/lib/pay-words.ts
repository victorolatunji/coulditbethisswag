// for clients outside Canada, before they pay and once they're charged
export const PAY_IN_CAD = "You pay in Canadian dollars. Your bank converts it to your currency.";

// what asking for a new item price takes off the shopper's pay: the card fee
// on the second payment (price_change in the database takes the same)
export const priceChange = (difference: number) => Math.round((difference * 0.029 + 0.3) * 100) / 100;

// is this place ("London, UK") outside Canada?
export const isAbroad = (place: string | null | undefined) => /, (?!CA$)[A-Z]{2}$/.test(place ?? "");

export const cad = (n: number) => `CA$${Number(n).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
