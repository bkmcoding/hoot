const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 200_000;
const AVATAR_SIZE = 160;
const AVATAR_PAPER_BG = "#fffaf1";

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read image file."));
      }
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

function downscaleSquareDataUrl(rawUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (
      typeof Image === "undefined" ||
      typeof document === "undefined" ||
      (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent))
    ) {
      resolve(rawUrl);
      return;
    }

    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = AVATAR_SIZE;
        canvas.height = AVATAR_SIZE;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        const side = Math.min(
          img.naturalWidth || AVATAR_SIZE,
          img.naturalHeight || AVATAR_SIZE
        );
        const sx = Math.max(0, ((img.naturalWidth || side) - side) / 2);
        const sy = Math.max(0, ((img.naturalHeight || side) - side) / 2);
        ctx.fillStyle = AVATAR_PAPER_BG;
        ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
        const compressed = canvas.toDataURL("image/jpeg", 0.82);
        resolve(compressed.startsWith("data:image/") ? compressed : rawUrl);
      } catch {
        resolve(rawUrl);
      }
    };
    img.onerror = () =>
      reject(
        new Error(
          "Could not decode image file. Please try another PNG, JPG, or WebP."
        )
      );
    img.src = rawUrl;
  });
}

/**
 * Validate and prepare an uploaded profile photo as a compact localStorage-safe data URL.
 */
export async function processAvatarFile(file: File): Promise<string> {
  if (!file.type || !file.type.startsWith("image/")) {
    throw new Error("Please choose an image file (PNG, JPG, or WebP).");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Profile image must be 5 MB or smaller.");
  }

  const rawUrl = await readFileAsDataUrl(file);
  const resized = await downscaleSquareDataUrl(rawUrl);
  if (!resized.startsWith("data:image/") || resized.length > MAX_DATA_URL_LENGTH) {
    throw new Error("Profile image is still too large after compression.");
  }
  return resized;
}
