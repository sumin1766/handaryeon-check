export const CAMP_URL = "https://www.handaryeoncamp.space/";

// Choose once by device, so rotating or resizing an iPad window never resets a form.
export function usesWebsite(os: string, pad: boolean, androidTablet: boolean) {
  return (os === "ios" && pad) || (os === "android" && androidTablet);
}

export function campPage(url: string) {
  return /^https:\/\/www\.handaryeoncamp\.space(?:\/|$)/i.test(url);
}
