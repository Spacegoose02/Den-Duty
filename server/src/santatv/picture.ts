// Puts Santa TV's frames together from frames.ts's layers: the map picture cropped to the camera, the slow layer
// (redrawn each second) and the fast layer (every frame). Rendering runs on libuv's threads (renderAsync), so the
// server keeps answering while the channel plays.
import zlib from 'node:zlib';
import { renderAsync } from '@resvg/resvg-js';
import {
  CAM, CRAWL_H, CRAWL_Y, H, RADAR, W, backgroundSvg, camera, weatherStripSvg, crawlSvg, crawlText, fastSvg, fontOptions, mapSvg, scene, slowSvg,
  type CamClip, type FrameInput, type MapKind,
} from './frames.ts';
import type { SleighRoute } from '../../../shared/holiday.ts';

type Img = { width: number; height: number; pixels: Buffer };

export async function renderSvg(svg: string): Promise<Img> {
  const r = await renderAsync(svg, { font: fontOptions(), background: 'rgba(0,0,0,0)' });
  return { width: r.width, height: r.height, pixels: r.pixels };
}
const render = renderSvg;

/** Brief TV scanline/brightening wipe over the CAM window on a clip transition (`u` from 0 to 1). */
export function camWipe(rgba: Buffer, u: number): void {
  if (u <= 0 || u >= 1 || rgba.length !== W * H * 4) return;
  const bandY = Math.round(CAM.y + u * CAM.h);
  const fade = 1 - u;
  for (let y = CAM.y; y < CAM.y + CAM.h; y++) {
    const dist = Math.abs(y - bandY);
    const scan = (y & 3) === 0 ? 0.55 : 1;
    const flash = dist < 14 ? (1 - dist / 14) * 140 * fade : 0;
    const row = y * W * 4;
    for (let x = CAM.x; x < CAM.x + CAM.w; x++) {
      const i = row + x * 4;
      const k = 1 - fade * (1 - scan) * 0.6;
      rgba[i] = Math.min(255, Math.round(rgba[i] * k + flash));
      rgba[i + 1] = Math.min(255, Math.round(rgba[i + 1] * k + flash));
      rgba[i + 2] = Math.min(255, Math.round(rgba[i + 2] * k + flash * 1.05));
    }
  }
}

/** Draws premultiplied RGBA `src` over `dst` (same size), skipping clear pixels four bytes at a time. */
export function over(dst: Buffer, src: Buffer, from = 0, to = src.length >> 2): void {
  const s32 = new Uint32Array(src.buffer, src.byteOffset, src.length >> 2);
  const d32 = new Uint32Array(dst.buffer, dst.byteOffset, dst.length >> 2);
  for (let p = from; p < to; p++) {
    const v = s32[p];
    if (v === 0) continue;
    const i = p << 2;
    const a = src[i + 3];
    if (a === 255) { d32[p] = v; continue; }
    const ia = 255 - a;
    dst[i] = src[i] + ((dst[i] * ia + 127) / 255 | 0);
    dst[i + 1] = src[i + 1] + ((dst[i + 1] * ia + 127) / 255 | 0);
    dst[i + 2] = src[i + 2] + ((dst[i + 2] * ia + 127) / 255 | 0);
  }
}

const routeKey = (r: SleighRoute) => `${r.night}|${r.homeName}|${r.homeT}|${r.stops.length}`;

export class Picture {
  private bg: Img | null = null;
  private maps = new Map<string, Promise<Img>>();
  private slow: { key: string; img: Promise<Img> } | null = null;
  private strip: { key: string; img: Promise<Img> } | null = null;
  private clipFast: { key: string; img: Promise<Img> } | null = null;
  private crawl: { text: string; img: Promise<Img> } | null = null;
  /** The layers of the last tracker picture, so the crawl can slide on between full redraws. */
  private layers: { crawl: Img; slow: Img; fast: Img } | null = null;

  private async background(): Promise<Img> {
    this.bg ??= await render(backgroundSvg());
    return this.bg;
  }

  private map(route: SleighRoute, kind: MapKind): Promise<Img> {
    const key = `${routeKey(route)}|${kind}`;
    let m = this.maps.get(key);
    if (!m) {
      if (this.maps.size > 4) this.maps.clear();
      m = render(mapSvg(route, kind));
      this.maps.set(key, m);
    }
    return m;
  }

  /**
   * One tracker frame (RGBA, opaque). `sec` drives the animation; `crawlAt` (pixels, from the frame's number in the
   * stream) places the crawl, so it moves the same distance every frame however late the frame was drawn. With a
   * clip, its picture (CAM.w × CAM.h RGBA) fills the camera window instead of the map.
   */
  async tracker(f: FrameInput, sec: number, crawlAt = Math.floor(sec * 120), clip?: CamClip & { pixels: Buffer }): Promise<Buffer> {
    const sc = scene(f);
    const cam = camera(f, sc);
    const clipKey = clip ? `${clip.title}|${clip.city ?? ''}` : '';
    const slowKey = `${Math.floor(f.now.getTime() / 1000)}|${routeKey(f.route)}|${sc.tag}|${cam.follow}|${clipKey}`;
    if (this.slow?.key !== slowKey) this.slow = { key: slowKey, img: render(slowSvg(f, sec, sc, cam, clip)) };
    const text = crawlText(f, sc);
    if (this.crawl?.text !== text) this.crawl = { text, img: render(crawlSvg(text).svg) };
    // Under a clip the radar's sweep and blip still move smoothly at 10 FPS.
    let fast: Promise<Img>;
    if (clip) {
      const key = `${Math.floor(sec * 10)}|${slowKey}`;
      if (this.clipFast?.key !== key) this.clipFast = { key, img: render(fastSvg(f, sec, sc, cam, false)) };
      fast = this.clipFast.img;
    } else fast = render(fastSvg(f, sec, sc, cam));
    const [bg, map, radar, slow, crawl, fastImg] = await Promise.all([
      this.background(), clip ? null : this.map(f.route, 'cam'), this.map(f.route, 'radar'), this.slow.img, this.crawl.img, fast,
    ]);
    const out = Buffer.from(bg.pixels);
    // The radar's world map, as it is.
    for (let y = 0; y < RADAR.h && y < radar.height; y++) {
      radar.pixels.copy(out, ((RADAR.y + y) * W + RADAR.x) * 4, y * radar.width * 4, (y * radar.width + Math.min(RADAR.w, radar.width)) * 4);
    }
    if (clip) {
      // The clip, in the camera window.
      if (clip.pixels.length === CAM.w * CAM.h * 4) {
        for (let y = 0; y < CAM.h; y++) clip.pixels.copy(out, ((CAM.y + y) * W + CAM.x) * 4, y * CAM.w * 4, (y + 1) * CAM.w * 4);
      }
    } else if (map) {
      // The close-up map, cropped to the camera (and wrapped around the date line).
      for (let y = CAM.y; y < CAM.y + CAM.h; y++) {
        const my = Math.max(0, Math.min(map.height - 1, y - cam.oy));
        let x = CAM.x;
        while (x < CAM.x + CAM.w) {
          const mx = (((x - cam.ox) % map.width) + map.width) % map.width;
          const n = Math.min(CAM.x + CAM.w - x, map.width - mx);
          map.pixels.copy(out, (y * W + x) * 4, (my * map.width + mx) * 4, (my * map.width + mx + n) * 4);
          x += n;
        }
      }
    }
    paintCrawl(out, crawl, crawlAt % crawl.width);
    over(out, fastImg.pixels);
    over(out, slow.pixels);
    this.layers = { crawl, slow, fast: fastImg };
    return out;
  }

  /**
   * The last tracker picture with only the crawl moved on to `crawlAt`: cheap enough for every frame, so the crawl
   * glides at the full frame rate while the rest is redrawn at half of it.
   */
  slideCrawl(last: Buffer, crawlAt: number): Buffer | null {
    const l = this.layers;
    if (!l || last.length !== W * H * 4) return null;
    const out = Buffer.from(last);
    paintCrawl(out, l.crawl, crawlAt % l.crawl.width);
    over(out, l.fast.pixels, CRAWL_Y * W, (CRAWL_Y + CRAWL_H) * W);
    over(out, l.slow.pixels, CRAWL_Y * W, (CRAWL_Y + CRAWL_H) * W);
    return out;
  }

  /** The little tag over a weather break (which fills the screen), redrawn each second. */
  weatherLayer(f: FrameInput, sec: number): Promise<Img> {
    const key = `${Math.floor(f.now.getTime() / 1000)}`;
    if (this.strip?.key !== key) this.strip = { key, img: render(weatherStripSvg(f, sec)) };
    return this.strip.img;
  }
}

/** Copies the crawl strip into the picture, starting `cx` pixels along it (and wrapping round). */
function paintCrawl(out: Buffer, crawl: Img, cx: number): void {
  for (let y = 0; y < CRAWL_H; y++) {
    let x = 0;
    while (x < W) {
      const sx = (cx + x) % crawl.width;
      const n = Math.min(W - x, crawl.width - sx);
      crawl.pixels.copy(out, ((CRAWL_Y + y) * W + x) * 4, (y * crawl.width + sx) * 4, (y * crawl.width + sx + n) * 4);
      x += n;
    }
  }
}

/** A PNG of an opaque RGBA frame, for previews. */
export function encodePng(rgba: Buffer, width = W, height = H): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}
