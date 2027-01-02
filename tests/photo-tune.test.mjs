// 사진 보정 도구 (2027-01-02)
//   node --test tests/photo-tune.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../tools/photo/tune.py', import.meta.url));
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const py = (...a) => spawnSync('python3', ['-I', ...a], { encoding: 'utf8' });
const ready = py('-c', 'import numpy, PIL').status === 0;
const opt = { skip: ready ? false : 'python3 · Pillow · numpy 가 없어 건너뜀' };

// 어두운 천장에 비스듬한 빛줄기 하나와, 얼굴 자리를 대신하는 잔무늬를 넣은 가상 사진
const MAKE = `
import sys, numpy as np
from PIL import Image
d = sys.argv[1]; h, w = 1800, 2400
y, x = np.mgrid[0:h, 0:w].astype(np.float32)
a = np.stack([34 + x / w * 90 + y / h * 60] * 3, -1); a[..., 0] += 14; a[..., 2] -= 10
t = np.abs(x - (1000 + (900 - y) * .3)) / 60
a += (np.clip(1 - t, 0, 1) * 70 * ((y > 100) & (y < 900)))[..., None]
a[1200:1400, 400:560] = np.random.default_rng(1).integers(0, 255, (200, 160, 3))
im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); ex = Image.Exif(); ex[0x010E] = 'secret-place'
im.save(d + '/a.jpg', quality=95, exif=ex)
`;
const READ = `
import sys, json, numpy as np
from PIL import Image
o = {}
for n in ('photo-01', 'thumb-01'):
    im = Image.open(sys.argv[1] + '/' + n + '.webp'); a = np.asarray(im.convert('RGB')).astype(float); k = im.width / 2400
    L = a.mean(-1); p = lambda x, y: float(L[int(y * k) - 6:int(y * k) + 6, int(x * k) - 6:int(x * k) + 6].mean())
    f = a[int(1205 * k):int(1395 * k), int(405 * k):int(555 * k)]
    o[n] = dict(size=im.size, exif=len(im.getexif()), ray=p(1120, 500) - (p(980, 500) + p(1260, 500)) / 2,
                colors=len(np.unique(f.reshape(-1, 3), axis=0)), black=float(np.percentile(L, 1)))
print(json.dumps(o))
`;

test('사진 보정: 크기·EXIF·얼굴 모자이크·적어 준 빛줄기', opt, () => {
  const d = mkdtempSync(join(tmpdir(), 'tune-'));
  try {
    assert.equal(py('-c', MAKE, d).status, 0);
    const run = (name, spot) => {
      writeFileSync(join(d, 'spots.json'), JSON.stringify({ 'a.jpg': spot }));
      const r = py(TOOL, d, '--out', join(d, name)); assert.equal(r.status, 0, r.stderr);
      return JSON.parse(py('-c', READ, join(d, name)).stdout);
    };
    const faces = [[400, 1200, 160, 200]];
    const off = run('off', { faces }), on = run('on', { faces, streaks: [[1000, 900, 1240, 100, 130]] });
    assert.deepEqual(on['photo-01'].size, [2000, 1500]); assert.deepEqual(on['thumb-01'].size, [1080, 810]);
    for (const k of ['photo-01', 'thumb-01']) assert.equal(on[k].exif, 0, '촬영 위치 같은 EXIF 가 남지 않음');
    assert.ok(on['photo-01'].black <= 14, '검은색이 뜨지 않음');
    assert.ok(on['photo-01'].colors < 3000, '얼굴 자리는 큰 네모 몇 개로 뭉개짐: ' + on['photo-01'].colors);
    assert.ok(off['photo-01'].ray > 40, '적지 않은 빛줄기는 그대로'); assert.ok(Math.abs(on['photo-01'].ray) < off['photo-01'].ray * .35, '적어 준 빛줄기는 걷힘');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('사진 보정: 얼굴을 확인하지 않았거나 덮어쓸 때는 멈춤', opt, () => {
  const d = mkdtempSync(join(tmpdir(), 'tune-'));
  try {
    py('-c', MAKE, d);
    const fails = (args, re) => { const r = py(TOOL, ...args); assert.notEqual(r.status, 0); assert.match(r.stderr, re); };
    const out = join(d, 'out');
    fails([d, '--out', out], /spots\.json 이 없습니다/);
    assert.equal(py(TOOL, d, '--init').status, 0);
    assert.equal(JSON.parse(readFileSync(join(d, 'spots.json'), 'utf8'))['a.jpg'].faces, null);
    fails([d, '--out', out], /확인하지 않은 사진: a\.jpg/); assert.ok(!existsSync(out));
    writeFileSync(join(d, 'spots.json'), JSON.stringify({ 'a.jpg': { faces: [[1, 2, 3]] } }));
    fails([d, '--out', out], /형식이 잘못/);
    writeFileSync(join(d, 'spots.json'), JSON.stringify({ 'a.jpg': { faces: [] } }));
    fails([d, '--out', d], /이미 사진이 있는 폴더/);
    fails([join(ROOT, 'assets/img/univ'), '--init'], /저장소 밖/);
    assert.ok(!readdirSync(join(ROOT, 'assets/img/univ')).includes('spots.json'));
  } finally { rmSync(d, { recursive: true, force: true }); }
});
