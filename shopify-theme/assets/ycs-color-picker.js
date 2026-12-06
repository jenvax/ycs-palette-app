export function bindColorPicker(hexInput, onPreview = () => {}) {
  const pad = document.createElement('div');
  pad.style.cssText = 'position:relative;height:100px;border-radius:6px;touch-action:none;';
  const dot = document.createElement('span');
  dot.style.cssText = 'position:absolute;width:12px;height:12px;transform:translate(-50%,-50%);border:2px solid white;box-shadow:0 0 0 1px #222;border-radius:50%;pointer-events:none';
  pad.append(dot);
  pad.setAttribute('aria-hidden', 'true');
  const controls = document.createElement('div');
  controls.className = 'ycs-picker-controls';
  const sliders = [['Hue', 360], ['Saturation', 100], ['Brightness', 100]].map(([name, max]) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'range';
    input.max = max;
    label.append(name, input);
    controls.append(label);
    return input;
  });
  hexInput.closest('label').before(pad, controls);
  const [hue, saturation, brightness] = sliders;
  function draw() {
    pad.style.background = 'linear-gradient(transparent,#000),linear-gradient(90deg,#fff,hsl(' + hue.value + ' 100% 50%))';
    dot.style.left = saturation.value + '%';
    dot.style.top = (100 - brightness.value) + '%';
  }
  function update() {
    const h = Number(hue.value) / 60;
    const s = Number(saturation.value) / 100;
    const v = Number(brightness.value) / 100;
    const channel = (n) => {
      const k = (n + h) % 6;
      return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0');
    };
    hexInput.value = ('#' + channel(5) + channel(3) + channel(1)).toUpperCase();
    draw();
    onPreview(hexInput.value);
  }
  function sync(preview = false) {
    const hex = hexInput.value.trim().replace(/^#/, '');
    if (!/^[0-9a-f]{6}$/i.test(hex)) return;
    const [r, g, b] = [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
    const max = Math.max(r, g, b), diff = max - Math.min(r, g, b);
    const sector = !diff ? 0 : max === r ? (g - b) / diff : max === g ? (b - r) / diff + 2 : (r - g) / diff + 4;
    hue.value = Math.round((sector * 60 + 360) % 360);
    saturation.value = max ? Math.round(100 * diff / max) : 0;
    brightness.value = Math.round(100 * max);
    draw();
    if (preview) onPreview('#' + hex.toUpperCase());
  }
  function point(event) {
    const rect = pad.getBoundingClientRect();
    const percent = (value) => Math.max(0, Math.min(100, Math.round(value * 100)));
    saturation.value = percent((event.clientX - rect.left) / rect.width);
    brightness.value = 100 - percent((event.clientY - rect.top) / rect.height);
    update();
  }
  pad.addEventListener('pointerdown', (event) => {
    pad.setPointerCapture(event.pointerId);
    point(event);
  });
  pad.addEventListener('pointermove', (event) => { if (pad.hasPointerCapture(event.pointerId)) point(event); });
  sliders.forEach((slider) => slider.addEventListener('input', update));
  hexInput.addEventListener('input', () => sync(true));
  sync();
  return sync;
}
