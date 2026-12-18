const HOME = "https://www.handaryeoncamp.space/";
function trusted(url) {
  try {
    const parsed = new URL(url);
    return parsed.origin === new URL(HOME).origin && !parsed.username && !parsed.password;
  } catch { return false; }
}
function permitted(permission, origin, types) {
  return trusted(origin) && (permission === "clipboard-sanitized-write" ||
    (permission === "media" && types?.length === 1 && types[0] === "video"));
}
module.exports = { HOME, trusted, permitted };
