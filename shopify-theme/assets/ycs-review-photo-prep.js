const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const reviewPhotoKey = (customer, photo) => 'ycs:review-prep:' + customer + ':' + photo;

export function readReviewAdjustment(customer, photo) {
  try {
    const controls = JSON.parse(sessionStorage.getItem(reviewPhotoKey(customer, photo)));
    if (controls && Number.isFinite(controls.brightness) && Number.isFinite(controls.contrast) && Number.isFinite(controls.temperature)) {
      return { brightness: clamp(controls.brightness, 50, 150), contrast: clamp(controls.contrast, 50, 150), temperature: clamp(controls.temperature, -80, 80) };
    }
  } catch { /* The submitted photo remains available without local settings. */ }
  return null;
}

export async function renderPhotoAdjustment(source, controls) {
    const img = await new Promise(function (resolve, reject) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = function () { resolve(image); };
      image.onerror = reject;
      image.src = source;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;

    const ctx = canvas.getContext('2d');
    const brightness = controls.brightness / 100;
    const contrast = controls.contrast / 100;
    const temperature = controls.temperature;

    ctx.filter = 'brightness(' + brightness + ') contrast(' + contrast + ')';
    ctx.drawImage(img, 0, 0);

    if (temperature !== 0) {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      for (let i = 0; i < data.length; i += 4) {
        let r = data[i];
        let g = data[i + 1];
        let b = data[i + 2];

        if (temperature > 0) {
          const t = temperature;
          r = clamp(r + t * 0.45, 0, 255);
          g = clamp(g + t * 0.25, 0, 255);
          b = clamp(b - t * 0.75, 0, 255);
        } else {
          const cool = Math.abs(temperature);
          r = clamp(r - cool * 0.35, 0, 255);
          g = clamp(g - cool * 0.45, 0, 255);
          b = clamp(b + cool * 0.9, 0, 255);
        }

        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
      }

      ctx.putImageData(imageData, 0, 0);
    }

    return canvas.toDataURL('image/webp', 0.9);
  }
