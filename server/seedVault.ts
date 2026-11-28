import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import zlib from 'zlib';

const execFileAsync = promisify(execFile);

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function createGradientPng(
  width: number,
  height: number,
  palette: [number, number, number][],
  style: 'horizon' | 'architectural' | 'aurora'
): Buffer {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  const [c1, c2, c3] = palette;

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    const ny = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const nx = x / (width - 1);
      const idx = rowStart + 1 + x * 4;

      let t = nx * 0.45 + ny * 0.55;
      let accent = 0;

      if (style === 'horizon') {
        const ridge = 0.62 + 0.08 * Math.sin(nx * 6.5) + 0.04 * Math.cos(nx * 14.0);
        if (ny > ridge) {
          t = 0.78 + (ny - ridge) * 0.5;
        } else {
          const sunDist = Math.hypot(nx - 0.72, (ny - 0.34) * (height / width));
          accent = Math.max(0, 1 - sunDist * 3.8);
        }
      } else if (style === 'architectural') {
        const grid =
          Math.abs((nx * 12) % 1) < 0.025 || Math.abs((ny * 8) % 1) < 0.03 ? 0.14 : 0;
        const diag = nx * 0.65 + ny * 0.35;
        t = Math.min(1, Math.max(0, diag + grid));
        const circle = Math.hypot(nx - 0.5, (ny - 0.48) * (height / width));
        if (circle < 0.24 && circle > 0.2) accent = 0.85;
      } else {
        const wave = 0.5 + 0.22 * Math.sin(nx * 5.2 + ny * 3.1) * Math.cos(ny * 4.4);
        t = Math.min(1, Math.max(0, wave));
        const glow = Math.hypot(nx - 0.32, (ny - 0.35) * (height / width));
        accent = Math.max(0, 1 - glow * 2.4) * 0.75;
      }

      const rBase = c1[0] * (1 - t) + c2[0] * t;
      const gBase = c1[1] * (1 - t) + c2[1] * t;
      const bBase = c1[2] * (1 - t) + c2[2] * t;

      raw[idx] = Math.min(255, Math.round(rBase * (1 - accent) + c3[0] * accent));
      raw[idx + 1] = Math.min(255, Math.round(gBase * (1 - accent) + c3[1] * accent));
      raw[idx + 2] = Math.min(255, Math.round(bBase * (1 - accent) + c3[2] * accent));
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Generates a real, playable stereo 44.1kHz PCM WAV chord pad (~2.5s)
 * so HTTP Range audio streaming and Lightbox playback work out of the box.
 */
function createSampleWav(): Buffer {
  const sampleRate = 22050;
  const durationSec = 3;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  const freqs = [261.63, 329.63, 392.0, 493.88]; // Cmaj7 chord
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, t * 4) * Math.min(1, (durationSec - t) * 2.2);
    let sample = 0;
    for (const f of freqs) {
      sample += Math.sin(2 * Math.PI * f * t) * 0.14;
    }
    const int16 = Math.max(-32767, Math.min(32767, Math.round(sample * env * 32767)));
    buf.writeInt16LE(int16, 44 + i * 2);
  }
  return buf;
}

async function ensureSampleVideo(rootDir: string): Promise<void> {
  const sampleVideoPath = path.join(rootDir, 'Demo-Studio-Reel.mp4');
  if (fs.existsSync(sampleVideoPath)) return;

  const refImage = path.join(rootDir, 'Spatial-Architecture-Grid.png');
  try {
    if (fs.existsSync(refImage)) {
      await execFileAsync(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-loop',
          '1',
          '-i',
          refImage,
          '-t',
          '2.5',
          '-vf',
          'scale=640:360:force_original_aspect_ratio=increase,crop=640:360,hue=h=t*28',
          '-r',
          '24',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          '-y',
          sampleVideoPath,
        ],
        { timeout: 10000 }
      );
    } else {
      await execFileAsync(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-f',
          'lavfi',
          '-i',
          'testsrc2=size=640x360:rate=24:duration=2',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          '-y',
          sampleVideoPath,
        ],
        { timeout: 10000 }
      );
    }
  } catch {
    // Host machine may not have ffmpeg installed; skip sample video generation silently
  }
}

export async function ensureSeededVault(rootDir: string): Promise<void> {
  await fs.promises.mkdir(rootDir, { recursive: true });
  await fs.promises.mkdir(path.join(rootDir, '.lan-trash'), { recursive: true });
  await fs.promises.mkdir(path.join(rootDir, '.lan-cache'), { recursive: true });
  await fs.promises.mkdir(path.join(rootDir, '.lan-staging'), { recursive: true });

  const existing = (await fs.promises.readdir(rootDir)).filter((n) => !n.startsWith('.lan-'));
  if (existing.length > 0) {
    await ensureSampleVideo(rootDir);
    return;
  }

  // Create curated folder structure
  const folders = [
    'รูปถ่ายจากกล้อง (Camera RAW)',
    'โปรเจกต์วิดีโอ 4K',
    'เอกสารงานและใบเสนอราคา',
    'ไฟล์เสียงและพอดแคสต์',
  ];
  for (const dir of folders) {
    await fs.promises.mkdir(path.join(rootDir, dir), { recursive: true });
  }

  // Real PNG photography / visual samples for instant thumbnail & FLIP Lightbox preview
  const png1 = createGradientPng(
    640,
    420,
    [
      [226, 238, 255],
      [71, 118, 230],
      [255, 226, 179],
    ],
    'horizon'
  );
  const png2 = createGradientPng(
    640,
    420,
    [
      [244, 245, 249],
      [139, 92, 246],
      [59, 130, 246],
    ],
    'architectural'
  );
  const png3 = createGradientPng(
    640,
    420,
    [
      [236, 253, 245],
      [16, 185, 129],
      [56, 189, 248],
    ],
    'aurora'
  );

  await fs.promises.writeFile(path.join(rootDir, 'Studio-Horizon-RAW.png'), png1);
  await fs.promises.writeFile(path.join(rootDir, 'Spatial-Architecture-Grid.png'), png2);
  await fs.promises.writeFile(path.join(rootDir, 'รูปถ่ายจากกล้อง (Camera RAW)', 'Morning-Aurora-01.png'), png3);
  await fs.promises.writeFile(path.join(rootDir, 'รูปถ่ายจากกล้อง (Camera RAW)', 'Blue-Hour-Skyline.png'), png1);

  // Real playable WAV audio sample
  await fs.promises.writeFile(
    path.join(rootDir, 'Ambient-Synth-Master.wav'),
    createSampleWav()
  );
  await fs.promises.writeFile(
    path.join(rootDir, 'ไฟล์เสียงและพอดแคสต์', 'Intro-Theme-24bit.wav'),
    createSampleWav()
  );

  // Clean vector SVG diagram inside the vault
  const svgDoc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" fill="none">
  <rect width="800" height="500" rx="24" fill="#F8FAFC"/>
  <rect x="40" y="40" width="720" height="420" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
  <rect x="90" y="150" width="180" height="190" rx="16" fill="#EFF6FF" stroke="#3B82F6" stroke-width="2"/>
  <rect x="530" y="150" width="180" height="190" rx="16" fill="#F5F3FF" stroke="#8B5CF6" stroke-width="2"/>
  <path d="M290 220H510M490 202L510 220L490 238" stroke="#3B82F6" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M510 270H290M310 252L290 270L310 288" stroke="#10B981" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="180" y="255" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="600" fill="#0F172A">PC Host</text>
  <text x="620" y="255" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="600" fill="#0F172A">iOS Client</text>
  <text x="400" y="105" text-anchor="middle" font-family="sans-serif" font-size="20" font-weight="600" fill="#334155">Parallel 4-Stream Chunk Architecture</text>
</svg>`;
  await fs.promises.writeFile(path.join(rootDir, 'LAN-Topology-Blueprint.svg'), svgDoc, 'utf8');

  // Rich documents
  await fs.promises.writeFile(
    path.join(rootDir, 'คู่มือการใช้งาน-AeroLAN.md'),
    `# คู่มือการใช้งาน AeroLAN Share (PC <-> iOS)\n\n## ฟีเจอร์หลักที่พร้อมใช้งาน\n- **Parallel Chunked Upload**: แบ่งไฟล์ขนาดใหญ่เป็นก้อน 8 MB ส่งพร้อมกัน 4-6 ท่อลงดิสก์โดยตรง\n- **HTTP Range Streaming**: สตรีมเสียงและวิดีโอข้ามช่วงเวลาได้ทันทีโดยไม่ต้องรอโหลดทั้งไฟล์\n- **Zero-Compression ZIP (Level 0)**: ดาวน์โหลดหลายไฟล์พร้อมกันแบบไม่เสียเวลาบีบอัด\n- **iOS Staging Shelf**: พักไฟล์จากฝั่ง iOS เพื่อให้ PC กดดึงเข้าโฟลเดอร์ปลายทางได้ทันที\n- **Soft Trash & Undo**: ลบไฟล์ปลอดภัย กู้คืนได้ภายใน 10 วินาที หรือเปิดถังขยะกู้คืนภายหลัง\n`,
    'utf8'
  );

  await fs.promises.writeFile(
    path.join(rootDir, 'เอกสารงานและใบเสนอราคา', 'LAN-Benchmark-Report.json'),
    JSON.stringify(
      {
        profile: 'Wi-Fi 6E / Gigabit Ethernet LAN',
        chunkSizeMB: 8,
        concurrentStreams: 4,
        zipCompressionLevel: 0,
        streamHighWaterMarkMB: 1,
        tcpNoDelay: true,
        supportsRangeRequests: true,
      },
      null,
      2
    ),
    'utf8'
  );

  await fs.promises.writeFile(
    path.join(rootDir, 'โปรเจกต์วิดีโอ 4K', 'Render-Notes.txt'),
    'ลำดับไฟล์โปรเจกต์วิดีโอ 4K ProRes\n- ฉาก 01: เปิดฉากสตูดิโอ\n- ฉาก 02: ทดสอบการโอนไฟล์ความเร็วสูงผ่าน LAN\n- สามารถอัปโหลดไฟล์ .mp4 / .mov จาก iPhone มาเก็บในโฟลเดอร์นี้ได้ทันที\n',
    'utf8'
  );

  await ensureSampleVideo(rootDir);
}
