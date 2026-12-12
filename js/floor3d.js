// Architectural cutaway of one floor, built from the developer's own unit polygons
// (SVG space 1508.7 x 411 px, ~0.0713 m per px): oak floors, low white walls cut at
// knee height, the developer's furniture linework etched on top, warm evening light.
// The canvas is transparent so a blurred render of the house sits behind it.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const PX = 0.0713, PW = 1508.681, PH = 410.956;
const WALL_H = 1.25, WALL_T = 0.16;
const SW = PW * PX, SD = PH * PX;

const toXZ = (x, y) => [(x - PW / 2) * PX, (y - PH / 2) * PX];
const parsePts = s => s.trim().split(/\s+/).map(p => p.split(',').map(Number));

export function initFloor(container, { data, info, onHover, onSelect, onFrame }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;

  const camera = new THREE.PerspectiveCamera(26, 1, 1, 900);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.06;
  controls.minPolarAngle = 0.12; controls.maxPolarAngle = Math.PI * 0.36;
  controls.minDistance = 22; controls.maxDistance = 900;
  controls.screenSpacePanning = false; controls.enablePan = false;
  controls.rotateSpeed = 0.5;

  // evening light: cool sky, low warm sun raking across the walls
  scene.add(new THREE.HemisphereLight(0xcfd9e6, 0x2a2420, 0.75));
  const sun = new THREE.DirectionalLight(0xffd3a1, 3.1);
  sun.position.set(-55, 48, 30); sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 2048);
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 24, bottom: -24, near: 10, far: 220 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9fb4d0, 0.5); fill.position.set(40, 30, -30); scene.add(fill);

  /* ---------- materials */
  const tl = new THREE.TextureLoader();
  const T = (path, rep, srgb) => { const t = tl.load(path); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const woodMaps = { map: T('assets/tex/laminate_floor_02_diff.jpg', 0.42, true), normalMap: T('assets/tex/laminate_floor_02_nor.jpg', 0.42), roughnessMap: T('assets/tex/laminate_floor_02_rough.jpg', 0.42) };
  const concrete = new THREE.MeshStandardMaterial({ map: T('assets/tex/concrete_wall_008_diff.jpg', 0.12, true), roughnessMap: T('assets/tex/concrete_wall_008_rough.jpg', 0.12), color: 0x6a6b6d, roughness: 1 });
  const slabEdge = new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.8, metalness: 0.2 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1ede6, roughness: 0.85 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x1f2226, roughness: 0.55, metalness: 0.35 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x9fb8c8, roughness: 0.05, metalness: 0, transmission: 0, transparent: true, opacity: 0.35 });

  // a hint of the floor below, so the slab reads as part of a building
  const below = new THREE.Group(); scene.add(below);
  for (let i = 1; i <= 3; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(SW + 1.2, 2.9, SD + 1.2), new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.6, metalness: 0.3, transparent: true, opacity: 0.85 - i * 0.2 }));
    b.position.y = -0.6 - i * 3.3 + 1.45; below.add(b);
    const band = new THREE.Mesh(new THREE.BoxGeometry(SW + 1.5, 0.35, SD + 1.5), new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.7, transparent: true, opacity: 0.9 - i * 0.22 }));
    band.position.y = -0.6 - i * 3.3 + 3.05; below.add(band);
  }

  const floorGroup = new THREE.Group(); scene.add(floorGroup);
  const planTex = {};
  const getPlan = f => planTex[f] || (planTex[f] = tl.load(`assets/plans/b1-${f}.png`, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; }));

  let units = [];           // { id, mesh, centroid, top, status }
  let current = null, hovered = null, selected = null, filterFn = null, hotId = null;
  const okUnit = u => !filterFn || filterFn(u.id);
  const TINT = { free: new THREE.Color(0xffffff), reserved: new THREE.Color(0xffd9a0), sold: new THREE.Color(0x4a4d51) };
  const DIM = new THREE.Color(0x34322f);

  function build(f) {
    floorGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    floorGroup.clear();
    units = [];
    // slab
    const slab = new THREE.Mesh(new THREE.BoxGeometry(SW + 1.2, 0.6, SD + 1.2), [slabEdge, slabEdge, concrete, slabEdge, slabEdge, slabEdge]);
    slab.position.y = -0.3; slab.receiveShadow = true; floorGroup.add(slab);
    // dark facade shell: a low parapet around the plate with glazing strips
    const shell = new THREE.Group();
    const segs = [[0, -SD / 2 - 0.3, SW + 1.2, 0.3], [0, SD / 2 + 0.3, SW + 1.2, 0.3], [-SW / 2 - 0.3, 0, 0.3, SD + 1.2], [SW / 2 + 0.3, 0, 0.3, SD + 1.2]];
    for (const [x, z, w, d] of segs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), shellMat); m.position.set(x, 0.45, z); m.castShadow = true; m.receiveShadow = true; shell.add(m);
      const g = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d * 0.4), glassMat); g.position.set(x, 1.15, z); shell.add(g);
    }
    floorGroup.add(shell);

    const polys = data.floors[f];
    let edges = 0; polys.forEach(p => edges += parsePts(p.points).length);
    const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wallMat, edges);
    const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), capMat, edges);
    walls.castShadow = true; walls.receiveShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let wi = 0;

    for (const p of polys) {
      const pts = parsePts(p.points);
      const shape = new THREE.Shape(pts.map(([x, y]) => { const [X, Z] = toXZ(x, y); return new THREE.Vector2(X, -Z); }));
      const geo = new THREE.ShapeGeometry(shape); geo.rotateX(-Math.PI / 2);
      const i = info(p.id);
      const mat = new THREE.MeshStandardMaterial({ ...(i.status === 'sold' ? {} : woodMaps), color: TINT[i.status].clone(), roughness: i.status === 'sold' ? 0.95 : 0.75, emissive: 0x000000 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = 0.02; mesh.receiveShadow = true; mesh.userData.id = p.id;
      floorGroup.add(mesh);
      let cx = 0, cz = 0, minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
      pts.forEach(([x, y]) => { const [X, Z] = toXZ(x, y); cx += X; cz += Z; minx = Math.min(minx, X); maxx = Math.max(maxx, X); minz = Math.min(minz, Z); maxz = Math.max(maxz, Z); });
      units.push({ id: p.id, mesh, centroid: new THREE.Vector3(cx / pts.length, 0, cz / pts.length), size: Math.max(maxx - minx, maxz - minz), status: i.status, type: i.type });

      for (let k = 0; k < pts.length; k++) {
        const [ax, az] = toXZ(...pts[k]), [bx, bz] = toXZ(...pts[(k + 1) % pts.length]);
        const len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
        q.setFromAxisAngle(up, -Math.atan2(bz - az, bx - ax));
        m.compose(new THREE.Vector3((ax + bx) / 2, WALL_H / 2, (az + bz) / 2), q, new THREE.Vector3(len + WALL_T, WALL_H, WALL_T));
        walls.setMatrixAt(wi, m);
        m.compose(new THREE.Vector3((ax + bx) / 2, WALL_H + 0.01, (az + bz) / 2), q, new THREE.Vector3(len + WALL_T + 0.01, 0.02, WALL_T + 0.02));
        caps.setMatrixAt(wi, m);
        wi++;
      }
    }
    walls.count = wi; caps.count = wi; floorGroup.add(walls, caps);

    // the developer's floor drawing, etched in graphite on top of the oak
    const plan = new THREE.Mesh(new THREE.PlaneGeometry(SW, SD),
      new THREE.MeshBasicMaterial({ map: getPlan(f), color: 0x24201b, transparent: true, depthWrite: false, opacity: 0.75 }));
    plan.rotation.x = -Math.PI / 2; plan.position.y = 0.05; plan.renderOrder = 2; floorGroup.add(plan);
  }

  /* ---------- camera */
  let inset = { right: 0, top: 0, bottom: 0 };   // px covered by interface around the plate
  function framePose() {
    const w = container.clientWidth, h = Math.max(container.clientHeight, 1);
    const uw = Math.max(w - inset.right, 200), uh = Math.max(h - inset.top - inset.bottom, 200);
    const portrait = w < h;
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const tv = Math.tan(vfov / 2), th = tv * w / h;
    // long side of the plate runs across a landscape screen, down a portrait one
    const along = SW * (portrait ? 1.02 : 1.06), across = SD * 1.5;
    const [needW, needH] = portrait ? [across, along] : [along, across];
    const dist = Math.max((needW / 2) / th * (w / uw), (needH / 2) / tv * (h / uh)) + SD * 0.25;
    const polar = portrait ? 0.22 : 0.5, az = portrait ? Math.PI / 2 : -0.06;
    const pos = new THREE.Vector3(Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az)).multiplyScalar(dist);
    return { pos, target: new THREE.Vector3(0, 0, 0) };
  }
  function frameAll(animate = true, fromAbove = false) {
    const { pos, target } = framePose();
    if (!animate) { camera.position.copy(pos); controls.target.copy(target); return Promise.resolve(); }
    if (fromAbove) { camera.position.copy(pos).multiplyScalar(0.35).setY(pos.y * 0.5 + 25); camera.position.x -= 12; controls.target.set(-6, 0, 0); }
    return fly(pos, target, fromAbove ? 2200 : 1400);
  }

  let flight = null;
  function fly(pos, target, dur = 1200) {
    const p0 = camera.position.clone(), t0 = controls.target.clone(), start = performance.now();
    controls.enabled = false;
    return new Promise(res => {
      flight = { tick() {
        const k = Math.min(1, (performance.now() - start) / dur), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        camera.position.lerpVectors(p0, pos, e); controls.target.lerpVectors(t0, target, e);
        if (k >= 1) { flight = null; controls.enabled = true; res(); }
      } };
    });
  }

  /* ---------- interaction */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let downAt = null;
  function pick(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(units.map(u => u.mesh), false)[0];
    return hit ? units.find(u => u.mesh === hit.object) : null;
  }
  renderer.domElement.addEventListener('pointermove', e => {
    if (downAt && e.buttons) return;
    const u = pick(e);
    if (u !== hovered) { hovered = u; renderer.domElement.style.cursor = u ? 'pointer' : ''; }
    onHover(u ? u.id : null, u ? screenOf(u) : null);
  });
  renderer.domElement.addEventListener('pointerleave', () => { hovered = null; onHover(null); });
  renderer.domElement.addEventListener('pointerdown', e => downAt = [e.clientX, e.clientY]);
  renderer.domElement.addEventListener('pointerup', e => {
    const d = downAt; downAt = null;
    if (!d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6) return;
    const u = pick(e); if (u) onSelect(u.id);
  });

  /* ---------- loop */
  function applyOffset() {
    const w = container.clientWidth, h = container.clientHeight;
    // shift the optical centre so the plate centres in the space the interface leaves free
    camera.setViewOffset(w, h, inset.right / 2, (inset.bottom - inset.top) / 2, w, h);
  }
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / Math.max(h, 1); applyOffset(); camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container); resize();
  const sceneEl = container.closest('.scene');
  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();
  const r0 = { w: 1, h: 1 };
  function screenOf(u, y = WALL_H + 0.4) {
    tmp.copy(u.centroid).setY(y).project(camera);
    return { x: (tmp.x + 1) / 2 * r0.w, y: (1 - tmp.y) / 2 * r0.h, z: tmp.z };
  }
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime();
    if (!sceneEl.classList.contains('is-active')) return;
    r0.w = container.clientWidth; r0.h = container.clientHeight;
    if (flight) flight.tick();
    controls.update();
    for (const u of units) {
      const isH = u === hovered || u.id === hotId, isS = selected && u.id === selected;
      const lift = isS ? 0.35 : isH ? 0.18 : 0.02;
      u.mesh.position.y += (lift - u.mesh.position.y) * 0.18;
      const ok = okUnit(u);
      u.mesh.material.color.copy(ok ? TINT[u.status] : DIM);
      u.mesh.material.emissive.setHex(isS ? 0x6a4a20 : isH ? 0x3a2a14 : 0x000000);
      u.mesh.material.emissiveIntensity = isS ? 0.8 + Math.sin(t * 3) * 0.2 : 1;
    }
    renderer.render(scene, camera);
    onFrame?.(id => { const u = units.find(x => x.id === id); return u ? screenOf(u) : null; });
  });

  return {
    async show(f, dir = 0) {
      current = f; selected = null;
      build(f);
      floorGroup.position.y = dir * 5;
      const mats = new Set(); floorGroup.traverse(o => { if (o.material) [].concat(o.material).forEach(m => mats.add(m)); });
      const base = new Map([...mats].map(m => [m, { t: m.transparent, o: m.opacity }]));
      mats.forEach(m => { m.transparent = true; m.opacity = 0; });
      const t0 = performance.now();
      await new Promise(res => {
        const step = () => {
          const k = Math.min(1, (performance.now() - t0) / 800), e = 1 - Math.pow(1 - k, 3);
          floorGroup.position.y = dir * 5 * (1 - e);
          mats.forEach(m => m.opacity = base.get(m).o * e);
          k < 1 ? requestAnimationFrame(step) : res();
        };
        step();
      });
      mats.forEach(m => { m.transparent = base.get(m).t; m.opacity = base.get(m).o; });
    },
    frameAll,
    setInset(o) { inset = { right: 0, top: 0, bottom: 0, ...o }; applyOffset(); camera.updateProjectionMatrix(); },
    setFilter(fn) { filterFn = fn; },
    setHot(id) { hotId = id; },
    refresh() { if (current) build(current); },
    units: () => units.map(u => ({ id: u.id, status: u.status })),
    select(id) {
      selected = id;
      const u = units.find(x => x.id === id); if (!u) return Promise.resolve();
      const c = u.centroid;
      const dir = camera.position.clone().sub(controls.target).normalize();
      return fly(c.clone().add(dir.multiplyScalar(34)), c.clone(), 1100);
    },
    deselect() { selected = null; },
    dive(id) {
      const u = units.find(x => x.id === id); if (!u) return Promise.resolve();
      const c = u.centroid;
      return fly(new THREE.Vector3(c.x + 0.2, 3.2, c.z + 0.6), c.clone().setY(0), 1300);
    },
  };
}
