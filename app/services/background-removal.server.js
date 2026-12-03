import { Buffer } from "node:buffer";
import process from "node:process";

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function removePhotoBackground(imageBase64) {
  const match = typeof imageBase64 === "string" &&
    /^(?:data:(image\/(?:png|jpeg|webp|heic));base64,)?([A-Za-z0-9+/]+={0,2})$/i.exec(imageBase64.trim());
  if (!match || match[2].length % 4 === 1) {
    throw failure(400, "Choose a valid photo and try again.");
  }

  const apiKey = process.env.PHOTOROOM_API_KEY?.trim();
  if (!apiKey) throw failure(503, "Background removal is temporarily unavailable.");

  const form = new FormData();
  const type = match[1]?.toLowerCase() || "image/png";
  form.append("image_file", new Blob([Buffer.from(match[2], "base64")], { type }), "upload." + type.split("/")[1]);
  form.append("format", "png");
  form.append("channels", "rgba");
  form.append("size", "auto");

  const response = await fetch("https://sdk.photoroom.com/v1/segment", {
    method: "POST",
    headers: { "x-api-key": apiKey, Accept: "image/png" },
    body: form,
    signal: AbortSignal.timeout(25000)
  });

  if (!response.ok) {
    console.error("Photoroom background removal returned HTTP", response.status);
    if (response.status === 402) throw failure(503, "Background removal has reached its usage limit. Please contact support.");
    if (response.status === 429) throw failure(429, "Background removal is busy. Please wait a moment and try again.");
    if ([400, 413, 415, 422].includes(response.status)) {
      throw failure(400, "This photo could not be processed. Try another JPG, PNG, or WebP photo.");
    }
    throw failure(502, "Background removal is temporarily unavailable. Please try again.");
  }

  const image = Buffer.from(await response.arrayBuffer());
  if (!image.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
    throw failure(502, "Background removal returned an invalid image. Please try again.");
  }
  return "data:image/png;base64," + image.toString("base64");
}
