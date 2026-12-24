export type CompressedImageResult = {
  file: File;
  width: number | null;
  height: number | null;
  wasCompressed: boolean;
};

const DEFAULT_MAX_DIMENSION = 1600;
const DEFAULT_MAX_BYTES = 1_500_000;

function readImageDimensions(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Không thể đọc dữ liệu ảnh."));
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function compressImageFile(
  file: File,
  options?: {
    maxDimension?: number;
    maxBytes?: number;
  },
): Promise<CompressedImageResult> {
  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_BYTES;

  if (typeof window === "undefined" || typeof document === "undefined" || !file.type.startsWith("image/")) {
    return {
      file,
      width: null,
      height: null,
      wasCompressed: false,
    };
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await readImageDimensions(objectUrl);
    const originalWidth = img.naturalWidth || img.width;
    const originalHeight = img.naturalHeight || img.height;

    if (!originalWidth || !originalHeight) {
      return { file, width: null, height: null, wasCompressed: false };
    }

    const scale = Math.min(1, maxDimension / Math.max(originalWidth, originalHeight));
    const targetWidth = Math.max(1, Math.round(originalWidth * scale));
    const targetHeight = Math.max(1, Math.round(originalHeight * scale));

    if (scale === 1 && file.size <= maxBytes) {
      return {
        file,
        width: originalWidth,
        height: originalHeight,
        wasCompressed: false,
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      return {
        file,
        width: originalWidth,
        height: originalHeight,
        wasCompressed: false,
      };
    }

    context.drawImage(img, 0, 0, targetWidth, targetHeight);

    let bestBlob: Blob | null = null;
    for (const quality of [0.85, 0.72, 0.6, 0.48]) {
      const candidate = await canvasToBlob(canvas, "image/jpeg", quality);
      if (!candidate) {
        continue;
      }
      bestBlob = candidate;
      if (candidate.size <= maxBytes) {
        break;
      }
    }

    if (!bestBlob || (bestBlob.size >= file.size && scale === 1)) {
      return {
        file,
        width: originalWidth,
        height: originalHeight,
        wasCompressed: false,
      };
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "citypulse-image";
    const compressedFile = new File([bestBlob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      width: targetWidth,
      height: targetHeight,
      wasCompressed: true,
    };
  } catch {
    return {
      file,
      width: null,
      height: null,
      wasCompressed: false,
    };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
    reader.readAsDataURL(file);
  });
}

export async function dataUrlToFile(dataUrl: string, fileName: string): Promise<File> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], fileName, { type: blob.type || "image/jpeg" });
}
