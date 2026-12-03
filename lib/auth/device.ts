export function describeDevice(userAgent: string) {
  const platform = /iPhone|iPad|iPod/i.test(userAgent) ? "iOS / iPadOS"
    : /Android/i.test(userAgent) ? "Android"
    : /Windows/i.test(userAgent) ? "Windows"
    : /CrOS/i.test(userAgent) ? "ChromeOS"
    : /Macintosh|Mac OS X/i.test(userAgent) ? "macOS"
    : /Linux/i.test(userAgent) ? "Linux" : "Unknown OS";
  const browser = /Edg(?:A|iOS)?\//i.test(userAgent) ? "Edge"
    : /OPR\/|Opera/i.test(userAgent) ? "Opera"
    : /Firefox\/|FxiOS\//i.test(userAgent) ? "Firefox"
    : /SamsungBrowser\//i.test(userAgent) ? "Samsung Internet"
    : /Chrome\/|CriOS\//i.test(userAgent) ? "Chrome"
    : /Safari\//i.test(userAgent) ? "Safari" : "Unknown browser";
  const device = /iPad|Tablet/i.test(userAgent) || (platform === "Android" && !/Mobile/i.test(userAgent)) ? "Tablet"
    : /iPhone|iPod|Mobile/i.test(userAgent) ? "Phone"
    : platform !== "Unknown OS" && platform !== "iOS / iPadOS" ? "Desktop or laptop" : "Unknown device";

  return { browser, platform, device };
}
