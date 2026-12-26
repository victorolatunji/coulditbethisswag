// for clients outside Canada, before they pay and once they're charged
export const PAY_IN_CAD = "You pay in Canadian dollars. Your bank converts it to your currency.";

// is this place ("London, UK") outside Canada?
export const isAbroad = (place: string | null | undefined) => /, (?!CA$)[A-Z]{2}$/.test(place ?? "");
