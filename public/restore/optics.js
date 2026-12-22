// Works as a classic script from file:// and in Node without a build step.
(function () {
  'use strict';

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // Clockwise in image coordinates (positive y points down).
  function valid(points) {
    if (!Array.isArray(points) || points.length !== 4) return false;
    for (const p of points) {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    }
    for (let i = 0; i < 4; i++) {
      const a = points[i], b = points[(i + 1) % 4], c = points[(i + 2) % 4];
      const edge = distance(a, b);
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (edge < 1 || !Number.isFinite(cross) || cross < edge * 0.01) return false;
    }
    return true;
  }

  // The projective map takes a unit square back into the source photograph.
  // Folding (width-1, height-1) into the coefficients makes the four extreme
  // pixel centres of the output land exactly on the selected corners.
  function projection([a, b, c, d], width, height) {
    const bx = b.x - c.x, by = b.y - c.y;
    const dx = d.x - c.x, dy = d.y - c.y;
    const sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y;
    const det = bx * dy - dx * by;
    const g = (sx * dy - dx * sy) / det;
    const h = (bx * sy - sx * by) / det;
    return [
      ((1 + g) * b.x - a.x) / (width - 1), ((1 + h) * d.x - a.x) / (height - 1), a.x,
      ((1 + g) * b.y - a.y) / (width - 1), ((1 + h) * d.y - a.y) / (height - 1), a.y,
      g / (width - 1), h / (height - 1)
    ];
  }

  function rectify(image, points, maxEdge) {
    const { width: w, height: h, data: src } = image;
    const [a, b, c, d] = points;
    // Physical aspect ratio is unknown. Estimate it from both pairs of edges.
    const across = 1 + (distance(a, b) + distance(c, d)) / 2;
    const down = 1 + (distance(a, d) + distance(b, c)) / 2;
    const scale = Math.min(1, maxEdge / Math.max(across, down));
    const width = Math.max(2, Math.round(across * scale));
    const height = Math.max(2, Math.round(down * scale));
    const data = new Uint8ClampedArray(width * height * 4);
    const [ax, ay, az, bx, by, bz, gx, gy] = projection(points, width, height);

    // Supersample small previews to retain fine type. Interpolate in
    // premultiplied alpha so transparent borders cannot leak colour into ink.
    const n = scale < 0.35 ? 3 : scale < 0.68 ? 2 : 1;
    for (let y = 0, out = 0; y < height; y++) {
      for (let x = 0; x < width; x++, out += 4) {
        let r = 0, g = 0, b = 0, alpha = 0;
        for (let v = 0; v < n; v++) {
          const py = y === 0 || y === height - 1 ? y : y + (v + 0.5) / n - 0.5;
          for (let u = 0; u < n; u++) {
            const px = x === 0 || x === width - 1 ? x : x + (u + 0.5) / n - 0.5;
            const den = gx * px + gy * py + 1;
            const sx = clamp((ax * px + ay * py + az) / den, 0, w - 1);
            const sy = clamp((bx * px + by * py + bz) / den, 0, h - 1);
            const ix = Math.floor(sx), iy = Math.floor(sy);
            const fx = sx - ix, fy = sy - iy;
            const p = (iy * w + ix) * 4, q = ix + 1 < w ? p + 4 : p;
            const step = iy + 1 < h ? w * 4 : 0;
            const t = p + step, z = q + step;
            const wp = (1 - fx) * (1 - fy) * src[p + 3], wq = fx * (1 - fy) * src[q + 3];
            const wt = (1 - fx) * fy * src[t + 3], wz = fx * fy * src[z + 3];
            alpha += wp + wq + wt + wz;
            r += wp * src[p] + wq * src[q] + wt * src[t] + wz * src[z];
            g += wp * src[p + 1] + wq * src[q + 1] + wt * src[t + 1] + wz * src[z + 1];
            b += wp * src[p + 2] + wq * src[q + 2] + wt * src[t + 2] + wz * src[z + 2];
          }
        }
        if (alpha > 0) {
          data[out] = r / alpha;
          data[out + 1] = g / alpha;
          data[out + 2] = b / alpha;
          data[out + 3] = alpha / (n * n);
        }
      }
    }
    return { data, width, height };
  }

  // Estimate a broad light gradient. Median slopes between opposing patches
  // reduce the influence of isolated illustrations, stains, and lettering.
  function lightSlope({ data, width, height }, luma) {
    const patches = [];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        let sum = 0, count = 0;
        for (let j = 0; j < 8; j++) {
          const row = Math.floor((y * 8 + j + 0.5) * height / 64);
          for (let k = 0; k < 8; k++) {
            const i = row * width + Math.floor((x * 8 + k + 0.5) * width / 64);
            if (data[i * 4 + 3] >= 128) {
              sum += luma[i];
              count++;
            }
          }
        }
        patches.push(count >= 32 ? sum / count : NaN);
      }
    }
    function slope(start, step) {
      const values = [];
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 3; j++) {
          const diff = patches[i * start + (7 - j) * step] - patches[i * start + j * step];
          if (Number.isFinite(diff)) values.push(diff * 8 / (7 - 2 * j));
        }
      }
      if (values.length < 6) return 0;
      values.sort((a, b) => a - b);
      const mid = Math.floor(values.length / 2);
      return (values[mid] + values[values.length - 1 - mid]) / 2;
    }
    return [slope(8, 1), slope(1, 8)];
  }

  // On light paper a cast shadow can cross just part of a cover. Estimate
  // the local paper level from bright pixels, skipping dark ink and artwork.
  function paperLight({data, width, height}, luma) {
    const columns = Math.min(32, Math.floor(width / 8));
    const rows = Math.min(32, Math.floor(height / 8));
    if (Math.min(columns, rows) < 8) return null;
    const cells = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const sample = [];
        for (let j = 0; j < 8; j++) {
          const line = Math.floor((y + (j + 0.5) / 8) * height / rows);
          for (let k = 0; k < 8; k++) {
            const i = line * width + Math.floor((x + (k + 0.5) / 8) * width / columns);
            if (data[4*i+3] >= 128) sample.push(i);
          }
        }
        sample.sort((a,b) => luma[a] - luma[b]);
        cells.push(sample.length >= 32 ? sample[Math.floor(sample.length * 0.68)] : -1);
      }
    }
    // Only use this model when most patches have a similar pale background.
    const sorted = cells.filter(i => i >= 0).sort((a,b) => luma[a] - luma[b]);
    const ref = sorted[Math.floor(sorted.length * 0.6)];
    const level = luma[ref];
    if (!level || level < 165) return null;
    const tint = (i, ch) => data[4*i+ch] - luma[i];
    const similar = i => i >= 0 && Math.abs(tint(i,0)-tint(ref,0)) < 18
      && Math.abs(tint(i,2)-tint(ref,2)) < 18;
    if (cells.filter(i => similar(i) && Math.abs(luma[i]-level) < 25).length < cells.length * 0.55) return null;
    const lift = cells.map(i => similar(i) && luma[i] >= level * 0.62
      ? clamp(level - luma[i] - 2, 0, 60) : 0);
    if (lift.filter(value => value > 22).length < cells.length * 0.02) return null;
    // Interpolate across cell centres to avoid seams. Scale the correction
    // by the pixel brightness below, so black print stays black.
    return (x,y) => {
      const u = clamp((x+0.5)*columns/width-0.5, 0, columns-1);
      const v = clamp((y+0.5)*rows/height-0.5, 0, rows-1);
      const a = Math.min(Math.floor(u),columns-2), b = Math.min(Math.floor(v),rows-2);
      const i = b*columns+a, j = i+columns;
      return (lift[i]*(1-u+a)+lift[i+1]*(u-a))*(1-v+b)
        + (lift[j]*(1-u+a)+lift[j+1]*(u-a))*(v-b);
    };
  }

  function luminance({ data, width, height }) {
    const luma = new Uint8Array(width * height);
    for (let i = 0; i < luma.length; i++) {
      const p = 4 * i;
      luma[i] = (54 * data[p] + 183 * data[p + 1] + 19 * data[p + 2] + 128) >> 8;
    }
    return luma;
  }

  // Measure the selected cover, not the table or the rest of the photograph.
  // Keep the analysis bounded even for full-resolution phone pictures.
  function recommend(image, corners) {
    const neutral = { lighting: 0, contrast: 0, sharpness: 0 };
    const preview = restore(image, corners, { ...neutral, maxEdge: 256 });
    const { data, width, height } = preview;
    const luma = luminance(preview);
    const levels = [], residuals = [];
    let colourful = 0;
    for (let i = 0; i < luma.length; i++) {
      const p = 4 * i;
      if (data[p + 3] < 128) continue;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      levels.push(luma[i]);
      if (Math.max(r,g,b) - Math.min(r,g,b) > 90) colourful++;
      // Estimate grain in relatively flat areas. Exclude edges of text and
      // illustrations so their contrast doesn't get mistaken for noise.
      if (i < width || i >= width * (height - 1) || i % width === 0 || i % width === width - 1) continue;
      const left = luma[i-1], right = luma[i+1], up = luma[i-width], down = luma[i+width];
      if (Math.abs(left-right) + Math.abs(up-down) <= 12) {
        residuals.push(Math.abs(luma[i] - (left + right + up + down) / 4));
      }
    }
    if (levels.length < 64) return neutral;
    const tones = Uint8Array.from(levels).sort();
    const percentile = q => tones[Math.floor(q * tones.length)];
    const high = percentile(0.98), range = high - percentile(0.02);
    if (range < 8) return neutral;

    // Preserve intentional dark or strongly coloured designs. Reserve the
    // strongest light correction for a shadow on a consistent paper colour.
    const artwork = percentile(0.5) < 85 || colourful > tones.length * 0.4;
    const [dx, dy] = lightSlope(preview, luma);
    const shadow = !artwork && paperLight(preview, luma);
    const lighting = shadow ? 100 : Math.min(artwork ? 10 : 60, Math.round(Math.hypot(dx,dy) * 1.5));
    const grain = residuals.length < tones.length * 0.05 ? 6
      : Float32Array.from(residuals).sort()[Math.floor(residuals.length / 2)];
    const detail = Math.min(1, range / 50, (255 - range) / 45);
    const contrast = Math.round(detail * clamp((210 - range) / 3, 0, artwork || high > 235 ? 10 : 30));
    const sharpness = Math.round(detail * clamp(47 - 7 * Math.max(0, grain - 2), 0, artwork ? 25 : 47));
    return { lighting, contrast, sharpness };
  }

  function adjust(image, sharpness, contrast, lighting) {
    const { data, width, height } = image;
    const luma = luminance(image);
    const [dx, dy] = lighting ? lightSlope(image, luma) : [0, 0];
    const local = lighting > 0.25 && paperLight(image, luma);
    const blend = local ? (lighting - 0.25) / 0.75 : 0;
    for (let y = 0, i = 0; y < height; y++) {
      const vertical = dy * (y / (height - 1) - 0.5);
      for (let x = 0; x < width; x++, i++) {
        const p = 4 * i;
        if (!data[p + 3]) continue;
        const v = luma[i], t = v / 255;
        // A gentle S-curve preserves both white and black. The same offset
        // on each channel retains the warm tint of old paper.
        let delta = contrast * v * (1 - t) * (2 * t - 1);
        let gain = 1;
        if (lighting) {
          const drift = dx * (x / (width - 1) - 0.5) + vertical;
          delta -= (1-blend) * lighting * clamp(drift, -36, 36) * Math.min(1, v / 32, (255 - v) / 32);
          if (local) gain += blend * local(x,y) / Math.max(150, v) * Math.min(1, (255 - v) / 60);
        }
        if (sharpness && x && y && x < width - 1 && y < height - 1) {
          const mean = ((data[p - 1] ? luma[i - 1] : v) + (data[p + 7] ? luma[i + 1] : v)
            + (data[p - width * 4 + 3] ? luma[i - width] : v)
            + (data[p + width * 4 + 3] ? luma[i + width] : v)) / 4;
          const detail = v - mean;
          // Ignore low-level noise and cap the boost at strong edges.
          delta += sharpness * Math.sign(detail) * clamp((Math.abs(detail) - 1.5) * 0.9, 0, 22);
        }
        data[p] = data[p] * gain + delta;
        data[p + 1] = data[p + 1] * gain + delta;
        data[p + 2] = data[p + 2] * gain + delta;
      }
    }
  }

  function restore(image, corners, options = {}) {
    const { data, width, height } = image;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 2 || height < 2 ||
        !ArrayBuffer.isView(data) || data.BYTES_PER_ELEMENT !== 1 || data.length !== width * height * 4) {
      throw new TypeError('Expected an RGBA image with at least two pixels per side.');
    }
    if (!valid(corners) || corners.some(p => p.x < 0 || p.x > width - 1 || p.y < 0 || p.y > height - 1)) {
      throw new RangeError('Select four corners clockwise inside the image.');
    }
    const { maxEdge = 2400, sharpness = 35, contrast = 12, lighting = 25 } = options;
    if (!Number.isInteger(maxEdge) || maxEdge < 2 || maxEdge > 8192 ||
        ![sharpness, contrast, lighting].every(Number.isFinite)) {
      throw new RangeError('Use a maximum edge from 2 to 8192 pixels and finite adjustments.');
    }
    const output = rectify(image, corners, maxEdge);
    if (sharpness || contrast || lighting) {
      const strength = n => clamp(n, 0, 100) / 100;
      adjust(output, strength(sharpness), strength(contrast), strength(lighting));
    }
    return output;
  }

  const api = Object.freeze({ valid, restore, recommend });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof self !== 'undefined') self.Optics = api;
}());
