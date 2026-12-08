#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>

struct RGBA {
  uint8_t r, g, b, a;
};

static bool read_pam_or_ppm(const char* path, int& w, int& h, std::vector<RGBA>& out) {
  FILE* f = fopen(path, "rb");
  if (!f) return false;
  char magic[16] = {0};
  if (fscanf(f, "%15s", magic) != 1) { fclose(f); return false; }
  std::string m(magic);
  if (m != "P6") { fclose(f); return false; }
  auto skip_ws_comments = [&](void) {
    int c;
    while ((c = fgetc(f)) != EOF) {
      if (c == '#') {
        while ((c = fgetc(f)) != EOF && c != '\n') {}
      } else if (c > ' ') {
        ungetc(c, f);
        break;
      }
    }
  };
  skip_ws_comments();
  int maxv = 255;
  if (fscanf(f, "%d", &w) != 1) { fclose(f); return false; }
  skip_ws_comments();
  if (fscanf(f, "%d", &h) != 1) { fclose(f); return false; }
  skip_ws_comments();
  if (fscanf(f, "%d", &maxv) != 1) { fclose(f); return false; }
  fgetc(f); // single whitespace
  std::vector<uint8_t> raw(size_t(w) * h * 3);
  if (fread(raw.data(), 1, raw.size(), f) != raw.size()) { fclose(f); return false; }
  fclose(f);
  out.resize(size_t(w) * h);
  for (size_t i = 0; i < out.size(); ++i) {
    out[i] = {raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2], 255};
  }
  return true;
}

static bool write_pam_rgba(const char* path, int w, int h, const std::vector<RGBA>& img) {
  FILE* f = fopen(path, "wb");
  if (!f) return false;
  fprintf(f, "P7\nWIDTH %d\nHEIGHT %d\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n", w, h);
  fwrite(img.data(), 4, size_t(w) * h, f);
  fclose(f);
  return true;
}

static float clamp01(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

// High-quality studio chroma-green key + color despill
static void chromakey_green(std::vector<RGBA>& img, int w, int h) {
  // Sample corner background color as reference
  int br = 0, bg = 0, bb = 0, cnt = 0;
  for (int y = 2; y < 12; ++y) {
    for (int x = 2; x < 12; ++x) {
      RGBA p = img[y * w + x];
      br += p.r; bg += p.g; bb += p.b; cnt++;
    }
  }
  float refG = cnt ? float(bg) / cnt : 255.0f;
  (void)refG;

  for (int i = 0; i < w * h; ++i) {
    float r = img[i].r / 255.0f;
    float g = img[i].g / 255.0f;
    float b = img[i].b / 255.0f;

    // Green dominance over max(R, B)
    float maxRB = std::max(r, b);
    float greenExcess = g - maxRB;

    // Smooth alpha ramp for anti-aliased silhouettes
    // Pure green bg has greenExcess ~ 0.85..1.0; object interior has greenExcess <= 0.05
    float alpha = 1.0f;
    if (greenExcess > 0.14f) {
      alpha = 1.0f - clamp01((greenExcess - 0.14f) / 0.22f);
    }
    // Dark green shadow/spill fringe check (low r & b, noticeable g)
    if (g > 0.28f && maxRB < g * 0.62f && greenExcess > 0.10f) {
      float a2 = 1.0f - clamp01((greenExcess - 0.10f) / 0.16f);
      alpha = std::min(alpha, a2);
    }

    // Despill: clamp green channel down toward average/max of red & blue on edge pixels
    if (g > maxRB) {
      float despillStrength = (alpha < 0.99f) ? 1.0f : 0.72f;
      float targetG = maxRB * 0.92f + std::min(r, b) * 0.08f;
      g = g + (targetG - g) * despillStrength;
    }

    img[i].r = uint8_t(std::round(clamp01(r) * 255.0f));
    img[i].g = uint8_t(std::round(clamp01(g) * 255.0f));
    img[i].b = uint8_t(std::round(clamp01(b) * 255.0f));
    img[i].a = uint8_t(std::round(clamp01(alpha) * 255.0f));
  }

  // Morphological edge cleanup: zero out isolated specks with very low alpha
  for (int i = 0; i < w * h; ++i) {
    if (img[i].a < 18) img[i].a = 0;
  }
}

// Premultiplied bilinear/area-averaged resample for crisp downscale/upscale without halo
static std::vector<RGBA> resize_and_place(
    const std::vector<RGBA>& src, int sw, int sh,
    int bx0, int by0, int bw, int bh,
    int outSize, int targetH, int bottomY) {
  std::vector<RGBA> out(size_t(outSize) * outSize, {0, 0, 0, 0});
  if (bw <= 0 || bh <= 0) return out;

  float scale = float(targetH) / float(bh);
  float maxW = outSize * 0.86f;
  if (bw * scale > maxW) {
    scale = maxW / float(bw);
  }
  float dstW = bw * scale;
  float dstH = bh * scale;
  float ox = (outSize - dstW) * 0.5f;
  float oy = float(bottomY) - dstH;

  for (int y = 0; y < outSize; ++y) {
    for (int x = 0; x < outSize; ++x) {
      float fx = (float(x) + 0.5f - ox) / scale + bx0;
      float fy = (float(y) + 0.5f - oy) / scale + by0;
      if (fx < bx0 - 0.5f || fx > bx0 + bw + 0.5f || fy < by0 - 0.5f || fy > by0 + bh + 0.5f) {
        continue;
      }

      // 2x2 supersampled bilinear in premultiplied alpha space
      double accR = 0, accG = 0, accB = 0, accA = 0;
      for (int sy = 0; sy < 2; ++sy) {
        for (int sx = 0; sx < 2; ++sx) {
          float px = fx + (sx - 0.5f) * 0.45f - 0.5f;
          float py = fy + (sy - 0.5f) * 0.45f - 0.5f;
          int x0 = int(std::floor(px));
          int y0 = int(std::floor(py));
          float tx = px - x0;
          float ty = py - y0;

          auto sample = [&](int ix, int iy) -> RGBA {
            if (ix < bx0 || ix >= bx0 + bw || iy < by0 || iy >= by0 + bh) return {0, 0, 0, 0};
            if (ix < 0 || ix >= sw || iy < 0 || iy >= sh) return {0, 0, 0, 0};
            return src[iy * sw + ix];
          };
          RGBA c00 = sample(x0, y0);
          RGBA c10 = sample(x0 + 1, y0);
          RGBA c01 = sample(x0, y0 + 1);
          RGBA c11 = sample(x0 + 1, y0 + 1);

          auto premul = [&](const RGBA& c, double wgt) {
            double a = (c.a / 255.0) * wgt;
            accR += (c.r / 255.0) * a;
            accG += (c.g / 255.0) * a;
            accB += (c.b / 255.0) * a;
            accA += a;
          };
          premul(c00, (1 - tx) * (1 - ty) * 0.25);
          premul(c10, tx * (1 - ty) * 0.25);
          premul(c01, (1 - tx) * ty * 0.25);
          premul(c11, tx * ty * 0.25);
        }
      }

      if (accA > 0.005) {
        double r = std::min(1.0, accR / accA);
        double g = std::min(1.0, accG / accA);
        double b = std::min(1.0, accB / accA);
        double a = std::min(1.0, accA);
        out[y * outSize + x] = {
          uint8_t(std::round(r * 255.0)),
          uint8_t(std::round(g * 255.0)),
          uint8_t(std::round(b * 255.0)),
          uint8_t(std::round(a * 255.0))
        };
      }
    }
  }
  return out;
}

struct BBox {
  int x0, y0, x1, y1, area;
};

static std::vector<BBox> find_components(const std::vector<RGBA>& img, int w, int h) {
  std::vector<uint8_t> vis(size_t(w) * h, 0);
  std::vector<BBox> boxes;
  std::vector<int> q;
  q.reserve(65536);

  for (int y = 2; y < h - 2; ++y) {
    for (int x = 2; x < w - 2; ++x) {
      int start = y * w + x;
      if (vis[start] || img[start].a <= 36) continue;
      vis[start] = 1;
      q.clear();
      q.push_back(start);
      int minX = x, maxX = x, minY = y, maxY = y;
      size_t head = 0;
      while (head < q.size()) {
        int cur = q[head++];
        int cy = cur / w;
        int cx = cur % w;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        const int dx[4] = {-1, 1, 0, 0};
        const int dy[4] = {0, 0, -1, 1};
        for (int k = 0; k < 4; ++k) {
          int nx = cx + dx[k];
          int ny = cy + dy[k];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          int ni = ny * w + nx;
          if (!vis[ni] && img[ni].a > 36) {
            vis[ni] = 1;
            q.push_back(ni);
          }
        }
      }
      if (int(q.size()) >= 1500 && (maxX - minX) >= 24 && (maxY - minY) >= 24) {
        boxes.push_back({minX, minY, maxX, maxY, int(q.size())});
      }
    }
  }
  std::sort(boxes.begin(), boxes.end(), [&](const BBox& a, const BBox& b) {
    int aRow = ((a.y0 + a.y1) / 2) > (h * 45 / 100) ? 1 : 0;
    int bRow = ((b.y0 + b.y1) / 2) > (h * 45 / 100) ? 1 : 0;
    if (aRow != bRow) return aRow < bRow;
    return a.x0 < b.x0;
  });
  return boxes;
}

int main(int argc, char** argv) {
  if (argc < 4) {
    fprintf(stderr, "Usage: %s <input.ppm> <out_dir> <white|black> [--list-cc | --pick i0,i1,i2,i3,i4,i5]\n", argv[0]);
    return 1;
  }
  int w = 0, h = 0;
  std::vector<RGBA> img;
  if (!read_pam_or_ppm(argv[1], w, h, img)) {
    fprintf(stderr, "Failed to read PPM %s\n", argv[1]);
    return 2;
  }

  chromakey_green(img, w, h);

  if (argc >= 5 && std::string(argv[4]) == "--list-cc") {
    auto boxes = find_components(img, w, h);
    printf("Found %zu components in %s (%dx%d):\n", boxes.size(), argv[1], w, h);
    for (size_t i = 0; i < boxes.size(); ++i) {
      printf("  [%zu] x=%d..%d y=%d..%d (%dx%d, area=%d)\n",
             i, boxes[i].x0, boxes[i].x1, boxes[i].y0, boxes[i].y1,
             boxes[i].x1 - boxes[i].x0 + 1, boxes[i].y1 - boxes[i].y0 + 1, boxes[i].area);
    }
    return 0;
  }

  const char* kinds[6] = {"K", "Q", "R", "B", "N", "P"};
  const int targetHeights[6] = {472, 444, 370, 420, 400, 330};
  const int outSize = 512;
  const int bottomY = 498;

  std::vector<int> picks;
  std::vector<BBox> ccBoxes;
  if (argc >= 6 && std::string(argv[4]) == "--pick") {
    ccBoxes = find_components(img, w, h);
    std::string spec(argv[5]);
    size_t pos = 0;
    while (pos < spec.size()) {
      size_t comma = spec.find(',', pos);
      if (comma == std::string::npos) comma = spec.size();
      picks.push_back(std::stoi(spec.substr(pos, comma - pos)));
      pos = comma + 1;
    }
    if (picks.size() != 6) {
      fprintf(stderr, "Expected 6 comma-separated indices for --pick\n");
      return 5;
    }
  }

  for (int idx = 0; idx < 6; ++idx) {
    int bx0, by0, bw, bh;
    if (!picks.empty()) {
      int ci = picks[idx];
      if (ci < 0 || ci >= int(ccBoxes.size())) {
        fprintf(stderr, "Component index %d out of range (found %zu)\n", ci, ccBoxes.size());
        return 6;
      }
      int pad = 2;
      bx0 = std::max(0, ccBoxes[ci].x0 - pad);
      by0 = std::max(0, ccBoxes[ci].y0 - pad);
      int bx1 = std::min(w - 1, ccBoxes[ci].x1 + pad);
      int by1 = std::min(h - 1, ccBoxes[ci].y1 + pad);
      bw = bx1 - bx0 + 1;
      bh = by1 - by0 + 1;
    } else {
      int col = idx % 3;
      int row = idx / 3;
      int cx0 = (col * w) / 3;
      int cx1 = ((col + 1) * w) / 3;
      int cy0 = (row * h) / 2;
      int cy1 = ((row + 1) * h) / 2;

      // Trim 4px inside cell edges to avoid boundary noise
      int sx0 = cx0 + 4, sx1 = cx1 - 4;
      int sy0 = cy0 + 4, sy1 = cy1 - 4;

      int minX = sx1, maxX = sx0, minY = sy1, maxY = sy0;
      for (int y = sy0; y < sy1; ++y) {
        for (int x = sx0; x < sx1; ++x) {
          if (img[y * w + x].a > 36) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX || maxY < minY) {
        fprintf(stderr, "Empty cell for %s\n", kinds[idx]);
        return 3;
      }

      int pad = 2;
      bx0 = std::max(cx0, minX - pad);
      by0 = std::max(cy0, minY - pad);
      int bx1 = std::min(cx1 - 1, maxX + pad);
      int by1 = std::min(cy1 - 1, maxY + pad);
      bw = bx1 - bx0 + 1;
      bh = by1 - by0 + 1;
    }

    std::vector<RGBA> piece = resize_and_place(
        img, w, h, bx0, by0, bw, bh, outSize, targetHeights[idx], bottomY);

    char outPath[512];
    snprintf(outPath, sizeof(outPath), "%s/%s_%s.pam", argv[2], argv[3], kinds[idx]);
    if (!write_pam_rgba(outPath, outSize, outSize, piece)) {
      fprintf(stderr, "Failed to write %s\n", outPath);
      return 4;
    }
    printf("%s_%s: srcBox=%dx%d -> out=%dx%d (targetH=%d)\n",
           argv[3], kinds[idx], bw, bh, outSize, outSize, targetHeights[idx]);
  }
  return 0;
}
