#!/usr/bin/env node
/**
 * 타로 카드 앞면 변환 — apps/web/tarot-raw/{카드ID}.{png,jpg,jpeg,webp} 를
 * 484×836(11:19) webp(품질 76)로 잘라 apps/web/public/tarot/cards/{카드ID}.webp 에 덮어쓴다.
 *
 *   npm run tarot:convert -w @saju/web             변환해서 덮어쓰기
 *   npm run tarot:convert -w @saju/web -- --dry    쓰지 않고 목록만 보기
 *   npm run tarot:convert -w @saju/web -- --top=0.5  세로로 남는 부분을 위아래 똑같이 자르기(기본 0.4)
 *
 * - 원본이 있는 카드만 바꾸고 없는 카드는 건너뛴다.
 * - 둥근 모서리는 화면(TarotCard.tsx 의 rounded-xl + overflow-hidden)이 잘라 내므로 그림은 네모 그대로 꽉 채운다.
 *   예전 원판 스캔처럼 모서리 바깥을 여백색으로 칠하지 않는다.
 * - 투명 부분이 있으면 밤하늘 남색(#060b24)으로 채운다.
 * - sharp 는 직접 의존성이 아니라 miniflare(@saju/api) 를 따라 저장소 루트 node_modules 에 설치돼 있다.
 * 출처·운영 원칙: docs/TAROT_ART.md, 프롬프트: docs/TAROT_PROMPTS.md
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW_DIR = join(WEB, 'tarot-raw');
const OUT_DIR = join(WEB, 'public', 'tarot', 'cards');
const W = 484;
const H = 836;
const QUALITY = 76;
const EXTS = ['png', 'jpg', 'jpeg', 'webp'];
const BG = '#060b24';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const topArg = args.find((a) => a.startsWith('--top='));
const topRatio = topArg ? Number(topArg.slice('--top='.length)) : 0.4;
if (!Number.isFinite(topRatio) || topRatio < 0 || topRatio > 1) {
  console.error('--top 값은 0~1 사이여야 합니다(0: 아래만 자름, 0.5: 가운데, 1: 위만 자름).');
  process.exit(1);
}
const unknownArgs = args.filter((a) => a !== '--dry' && !a.startsWith('--top='));
if (unknownArgs.length) {
  console.error(`알 수 없는 옵션: ${unknownArgs.join(' ')} (쓸 수 있는 옵션: --dry, --top=0~1)`);
  process.exit(1);
}

/** 카드 ID 78개 — major-00..21, 수트별 01..14(11 페이지 · 12 나이트 · 13 퀸 · 14 킹) */
const pad = (n) => String(n).padStart(2, '0');
const IDS = [
  ...Array.from({ length: 22 }, (_, i) => `major-${pad(i)}`),
  ...['wands', 'cups', 'swords', 'pentacles'].flatMap((s) => Array.from({ length: 14 }, (_, i) => `${s}-${pad(i + 1)}`)),
];

const kb = (bytes) => `${(bytes / 1024).toFixed(1)}KB`;
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)}MB`;
const fileSize = (p) => (existsSync(p) ? statSync(p).size : 0);

/** ['major-01','major-02','major-03','cups-05'] → 'major-01~03, cups-05' */
function compact(ids) {
  const groups = new Map();
  for (const id of ids) {
    const [prefix, num] = id.split('-');
    if (!groups.has(prefix)) groups.set(prefix, []);
    groups.get(prefix).push(Number(num));
  }
  const parts = [];
  for (const [prefix, nums] of groups) {
    let start = nums[0];
    let prev = nums[0];
    const flush = () => parts.push(start === prev ? `${prefix}-${pad(start)}` : `${prefix}-${pad(start)}~${pad(prev)}`);
    for (const n of nums.slice(1)) {
      if (n === prev + 1) {
        prev = n;
        continue;
      }
      flush();
      start = prev = n;
    }
    flush();
  }
  return parts.join(', ');
}

if (!existsSync(RAW_DIR)) {
  console.error(`원본 폴더가 없습니다: ${RAW_DIR}`);
  process.exit(1);
}

// 원본 폴더 훑기 — 이름 규칙에 맞지 않는 파일도 알려 준다(major-0.png, Major-00.PNG 같은 실수)
const rawFiles = readdirSync(RAW_DIR).filter((f) => !f.startsWith('.') && f !== 'README.md');
const known = new Set();
const jobs = [];
const skipped = [];
for (const id of IDS) {
  const found = EXTS.map((e) => `${id}.${e}`).filter((f) => rawFiles.includes(f));
  found.forEach((f) => known.add(f));
  if (!found.length) {
    skipped.push(id);
    continue;
  }
  if (found.length > 1) console.warn(`! ${id}: 원본이 여러 개라 ${found[0]} 만 씁니다(${found.slice(1).join(', ')} 무시)`);
  jobs.push({ id, src: join(RAW_DIR, found[0]), srcName: found[0], out: join(OUT_DIR, `${id}.webp`) });
}
const strays = rawFiles.filter((f) => !known.has(f));

let sharp = null;
if (!dry && jobs.length) {
  try {
    sharp = (await import('sharp')).default;
  } catch {
    console.error('sharp 를 불러오지 못했습니다. 저장소 루트에서 npm install 을 먼저 실행하세요.');
    process.exit(1);
  }
}

console.log(`${dry ? '[미리 보기] ' : ''}원본 ${RAW_DIR}`);
console.log(`출력 ${OUT_DIR} — ${W}×${H} webp q${QUALITY}, 세로 자르기 위쪽 비율 ${topRatio}\n`);

let written = 0;
let failed = 0;
for (const job of jobs) {
  const before = fileSize(job.out);
  if (dry) {
    console.log(`  변환 예정 ${job.srcName} → ${job.id}.webp (지금 ${kb(before)})`);
    continue;
  }
  try {
    // EXIF 회전을 먼저 반영한 크기를 기준으로 11:19 영역을 잘라 낸 뒤 줄인다
    const { data, info } = await sharp(job.src).rotate().raw().toBuffer({ resolveWithObject: true });
    const sw = info.width;
    const sh = info.height;
    const ratio = W / H;
    let cw = sw;
    let ch = sh;
    let left = 0;
    let top = 0;
    if (sw / sh > ratio) {
      // 원본이 더 넓다 — 좌우를 가운데 기준으로 자른다
      cw = Math.round(sh * ratio);
      left = Math.round((sw - cw) / 2);
    } else {
      // 원본이 더 길다(9:16 등) — 남는 세로를 topRatio 만큼 위에서, 나머지를 아래에서 자른다
      ch = Math.round(sw / ratio);
      top = Math.round((sh - ch) * topRatio);
    }
    if (cw < W || ch < H) console.warn(`! ${job.id}: 원본이 작아(${sw}×${sh}) 늘려서 씁니다. 더 큰 해상도로 받는 편이 좋습니다.`);
    await sharp(data, { raw: { width: sw, height: sh, channels: info.channels } })
      .extract({ left, top, width: cw, height: ch })
      .resize(W, H, { fit: 'cover', kernel: 'lanczos3' })
      .flatten({ background: BG })
      .webp({ quality: QUALITY, smartSubsample: true, effort: 6 })
      .toFile(job.out);
    const after = fileSize(job.out);
    written += after;
    console.log(`  변환 ${job.srcName} (${sw}×${sh}) → ${job.id}.webp ${kb(before)} → ${kb(after)}`);
  } catch (e) {
    failed++;
    console.error(`  실패 ${job.srcName}: ${e instanceof Error ? e.message : e}`);
  }
}

console.log(`\n${dry ? '변환 예정' : '변환'} ${jobs.length - failed}장${failed ? `, 실패 ${failed}장` : ''}${dry ? '' : ` (새로 쓴 파일 합계 ${written >= 1024 * 1024 ? mb(written) : kb(written)})`}`);
console.log(`건너뜀(원본 없음) ${skipped.length}장${skipped.length ? `: ${compact(skipped)}` : ''}`);
if (strays.length) console.log(`이름 규칙에 맞지 않아 무시한 파일 ${strays.length}개: ${strays.join(', ')}`);

const total = IDS.reduce((sum, id) => sum + fileSize(join(OUT_DIR, `${id}.webp`)), 0);
console.log(`public/tarot/cards 78장 합계 ${mb(total)}`);
if (jobs.length && skipped.length) {
  console.log(`\n주의: 78장 중 ${jobs.length}장만 새 그림입니다. 원판과 섞인 채로 커밋·배포하지 말고, 78장을 모두 채운 뒤 한꺼번에 교체하세요(docs/TAROT_ART.md).`);
}
if (failed) process.exit(1);
