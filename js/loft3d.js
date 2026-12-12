// Walkable 3D model of the typical META loft (unit F402, 39.3 m², ceiling 4.3 m),
// built by hand from the developer's typical floor plan, dressed with CC0 Poly Haven
// textures and furniture. Axes: x across the unit (0 = kitchen wall),
// z from the window (0) to the entrance (D), y up.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const W = 3.3, D = 11, H = 4.3;     // interior width, depth, ceiling height
const G = 2.45, SLAB = 0.22;        // gallery floor level and slab thickness
const GZ = 6.5;                     // gallery starts here and runs to the entrance
const ST = { x0: 2.25, x1: W, z0: 4.5, z1: GZ };  // staircase footprint
const EYE = 1.62, R = 0.24;
const BX = 1.55, BZ0 = 7.0, BZ1 = 10.4;          // bathroom box under the gallery

const HOTSPOTS = [
  { n: 1, label: 'Obývací prostor', p: [1.7, 1.25, 1.7], img: 'f402-02', tp: 'Obývák' },
  { n: 2, label: 'Kuchyň a jídelna', p: [0.75, 1.45, 4.7], img: 'f402-03', tp: 'Kuchyň' },
  { n: 3, label: 'Schodiště', p: [2.75, 1.5, 5.3], img: 'f402-04', tp: 'Obývák' },
  { n: 4, label: 'Galerie s ložnicí', p: [1.25, G + 1.05, 9.3], img: 'f402-05', tp: 'Galerie' },
];
export const TELEPORTS = [
  { label: 'Obývák', pos: [2.1, 0, 4.4], yaw: 0.15, pitch: -0.08 },
  { label: 'U okna', pos: [1.4, 0, 0.8], yaw: Math.PI - 0.3, pitch: 0.12 },
  { label: 'Kuchyň', pos: [2.2, 0, 2.7], yaw: 2.55, pitch: -0.1 },
  { label: 'Galerie', pos: [2.2, G, 7.3], yaw: Math.PI * 0.85, pitch: -0.15 },
  { label: 'Pod galerií', pos: [2.1, 0, 9.6], yaw: 0.05, pitch: 0.18 },
  { label: 'Vstup', pos: [2.15, 0, 10.6], yaw: 0, pitch: 0.05 },
];

export async function initLoft(container, { openViewer }) {
  const loading = document.getElementById('loft-loading');
  const mobile = matchMedia('(max-width: 860px)').matches;

  /* ---------------- renderer, scene, camera */
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x191c1d);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 300);

  /* ---------------- textures */
  const tl = new THREE.TextureLoader();
  const T = (path, rx = 1, ry = 1, srgb = false) => {
    const t = tl.load(path);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const pbr = (name, rx, ry, extra = {}) => new THREE.MeshStandardMaterial(Object.assign({
    map: T(`assets/tex/${name}_diff.jpg`, rx, ry, true),
    normalMap: T(`assets/tex/${name}_nor.jpg`, rx, ry),
    roughnessMap: T(`assets/tex/${name}_rough.jpg`, rx, ry),
  }, extra));

  const rand = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const canvasTex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  };
  // the renders put a graphic black-and-white mural on the long wall
  const mural = canvasTex(4096, 1600, (g, w, h) => {
    g.fillStyle = '#ecebe6'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
    for (let i = 0; i < 900; i++) {
      g.strokeStyle = rand() < .8 ? `rgba(38,38,38,${.45 + rand() * .45})` : 'rgba(140,140,140,.5)';
      g.lineWidth = 1 + rand() * 5;
      const x = rand() * w, y = rand() * h, a = rand() * Math.PI, l = 12 + rand() * 90;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * l * .5 + (rand() - .5) * 50, y + Math.sin(a) * l * .5 + (rand() - .5) * 50, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  });
  const artTex = (hue) => canvasTex(512, 640, (g, w, h) => {
    g.fillStyle = '#f2efe9'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `hsla(${hue + rand() * 50 - 25}, ${55 + rand() * 30}%, ${35 + rand() * 30}%, .9)`;
      g.beginPath(); g.ellipse(rand() * w, rand() * h, 30 + rand() * 120, 20 + rand() * 90, rand() * 3, 0, 7); g.fill();
    }
    g.strokeStyle = '#1e1e1e'; g.lineWidth = 9;
    for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(rand() * w, rand() * h); g.lineTo(rand() * w, rand() * h); g.stroke(); }
  });

  /* ---------------- materials */
  const M = {
    floor: pbr('laminate_floor_02', W / 1.6, D / 1.6, { roughness: 1 }),
    galFloor: pbr('laminate_floor_02', W / 1.6, (D - GZ) / 1.6, { roughness: 1 }),
    plaster: pbr('white_plaster_02', 3, 3, { color: 0xf3f1ec }),
    plasterShort: pbr('white_plaster_02', 2, 2, { color: 0xf3f1ec }),
    ceiling: pbr('concrete_wall_008', 1.5, 4),
    slab: pbr('concrete_wall_008', 1, 1),
    mural: new THREE.MeshStandardMaterial({ map: mural, normalMap: T('assets/tex/white_plaster_02_nor.jpg', 4, 2), roughness: 0.9 }),
    leather: pbr('brown_leather', 2, 2, { color: 0xc58e62 }),
    graphite: new THREE.MeshStandardMaterial({ color: 0x2b2f31, roughness: 0.45, metalness: 0.15 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x18191a, roughness: 0.35, metalness: 0.85 }),
    linen: new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 1 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x6e6b3a, roughness: 1 }),
    fabric: new THREE.MeshStandardMaterial({ color: 0x8a8984, roughness: 1 }),
    wood: new THREE.MeshStandardMaterial({ map: T('assets/tex/laminate_floor_02_diff.jpg', 1, 1, true), roughness: 0.55 }),
    tile: new THREE.MeshStandardMaterial({ color: 0xe0ded8, roughness: 0.25 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf6f5f1, roughness: 0.35 }),
    rug: new THREE.MeshStandardMaterial({ color: 0x8f8c86, roughness: 1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.1, metalness: 0 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.15, metalness: 0.6 }),
    curtain: new THREE.MeshStandardMaterial({ color: 0x3a3c3d, roughness: 1, side: THREE.DoubleSide }),
  };

  const root = new THREE.Group(); scene.add(root);
  const add = (mesh, parent = root) => { mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const box = (w, h, d, mat, x, y, z, parent = root, opts = {}) => {
    const m = add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), parent);
    m.position.set(x + w / 2, y + h / 2, z + d / 2);
    if (opts.cast === false) m.castShadow = false;
    return m;
  };
  const soft = (w, h, d, r, mat, x, y, z, parent = root) => {
    const m = add(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat), parent);
    m.position.set(x + w / 2, y + h / 2, z + d / 2); return m;
  };
  const cyl = (rt, rb, h, mat, x, y, z, seg = 32, parent = root) => {
    const m = add(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat), parent);
    m.position.set(x, y + h / 2, z); return m;
  };

  /* ---------------- shell */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M.floor);
  floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, D / 2); floor.receiveShadow = true; root.add(floor);

  const walls = [];
  const wall = (mat, w, h, pos, rotY, normal) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.receiveShadow = true; g.add(m);
    g.position.set(...pos); g.rotation.y = rotY; root.add(g);
    walls.push({ obj: g, normal: new THREE.Vector3(...normal), center: new THREE.Vector3(...pos) });
    return g;
  };
  wall(M.mural, D, H, [0, H / 2, D / 2], Math.PI / 2, [-1, 0, 0]);
  wall(M.plaster, D, H, [W, H / 2, D / 2], -Math.PI / 2, [1, 0, 0]);
  wall(M.plasterShort, W, H, [W / 2, H / 2, D], Math.PI, [0, 0, 1]);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M.ceiling);
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(W / 2, H, D / 2); root.add(ceiling);
  // exposed concrete beam across the ceiling, as in the renders
  box(W, 0.35, 0.3, M.slab, 0, H - 0.35, 3.9);

  // window wall: full-height steel glazing with a balcony door, curtains on both sides
  const win = new THREE.Group(); root.add(win);
  walls.push({ obj: win, normal: new THREE.Vector3(0, 0, -1), center: new THREE.Vector3(W / 2, H / 2, 0) });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(W, H), M.glass); glass.position.set(W / 2, H / 2, 0); win.add(glass);
  for (const x of [0, 1.1, 2.3, W - 0.06]) box(0.06, H, 0.1, M.steel, x, 0, -0.05, win);
  for (const y of [0, 2.4, H - 0.06]) box(W, 0.06, 0.1, M.steel, 0, y, -0.05, win);
  box(0.03, 0.9, 0.04, M.steel, 2.42, 0.7, 0.03, win);
  const curtain = (x0, w) => {
    const g = new THREE.PlaneGeometry(w, H - 0.15, 48, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / w) * Math.PI * 9) * 0.05);
    g.computeVertexNormals();
    const m = add(new THREE.Mesh(g, M.curtain), win); m.position.set(x0 + w / 2, (H - 0.15) / 2, 0.16);
    box(W, 0.03, 0.03, M.steel, 0, H - 0.12, 0.14, win);
  };
  curtain(0.02, 0.5); curtain(W - 0.42, 0.4);

  const balc = new THREE.Group(); root.add(balc);
  box(1.3, 0.12, 1.05, M.slab, 2.05, -0.12, -1.05, balc);
  for (let i = 0; i <= 13; i++) box(0.02, 1.05, 0.02, M.steel, 2.05 + i * 0.1, 0, -1.05, balc);
  box(1.3, 0.04, 0.05, M.steel, 2.05, 1.05, -1.07, balc);

  // the view: the developer's own aerial renders of the Vltava valley, day and blue hour
  const viewDay = T('assets/img/cam-cam-aerial-odpoledne-6.jpg', 1, 1, true), viewEve = T('assets/img/cam-aerial-blue-hour-15-crop.jpg', 1, 1, true);
  for (const t of [viewDay, viewEve]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
  const backdropMat = new THREE.MeshBasicMaterial({ map: viewDay, toneMapped: false });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(150, 75), backdropMat);
  backdrop.position.set(W / 2, 4, -55); root.add(backdrop);

  /* ---------------- gallery & stairs */
  const gal = new THREE.Group(); root.add(gal);
  box(W, SLAB, D - GZ, M.slab, 0, G - SLAB, GZ, gal);
  const galFloor = new THREE.Mesh(new THREE.PlaneGeometry(W, D - GZ), M.galFloor);
  galFloor.rotation.x = -Math.PI / 2; galFloor.position.set(W / 2, G + 0.002, (GZ + D) / 2); galFloor.receiveShadow = true; gal.add(galFloor);
  // black steel mesh railing (the renders use a welded grid)
  const meshTex = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#141516'; g.lineWidth = 10; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke(); } });
  meshTex.wrapS = meshTex.wrapT = THREE.RepeatWrapping;
  const railMat = (rx) => { const t = meshTex.clone(); t.repeat.set(rx, 4); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.4 }); };
  const rail1 = new THREE.Mesh(new THREE.PlaneGeometry(ST.x0, 1.0), railMat(ST.x0 * 4)); rail1.position.set(ST.x0 / 2, G + 0.5, GZ); gal.add(rail1);
  box(ST.x0, 0.04, 0.05, M.steel, 0, G + 1.0, GZ - 0.025, gal);
  const steps = 12, rise = G / steps, run = (ST.z1 - ST.z0) / steps;
  for (let i = 0; i < steps; i++) {
    box(ST.x1 - ST.x0, 0.05, run + 0.02, M.wood, ST.x0, (i + 1) * rise - 0.05, ST.z0 + i * run, gal);
    box(ST.x1 - ST.x0, (i + 1) * rise - 0.05, run, M.white, ST.x0, 0, ST.z0 + i * run, gal, { cast: false });
  }
  // stair stringer railing
  // stair handrail and balusters
  const runLen = ST.z1 - ST.z0, slope = Math.atan2(G, runLen);
  const hr = add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, Math.hypot(runLen, G)), M.steel), gal);
  hr.position.set(ST.x0 + 0.02, G / 2 + 0.92, (ST.z0 + ST.z1) / 2); hr.rotation.x = -slope;
  for (let i = 0; i < steps; i += 2) box(0.018, 0.92, 0.018, M.steel, ST.x0 + 0.01, (i + 1) * rise, ST.z0 + i * run + run / 2, gal);

  /* ---------------- living */
  box(1.7, 0.012, 2.3, M.rug, 0.95, 0, 0.75);
  // modular sofa in cognac leather
  soft(0.95, 0.42, 2.0, 0.08, M.leather, 0.04, 0, 0.8);
  soft(0.28, 0.45, 2.0, 0.1, M.leather, 0.04, 0.38, 0.8);
  soft(0.95, 0.26, 0.26, 0.1, M.leather, 0.04, 0.38, 0.8);
  soft(0.95, 0.26, 0.26, 0.1, M.leather, 0.04, 0.38, 2.54);
  for (const z of [1.15, 1.75]) soft(0.6, 0.14, 0.55, 0.06, M.leather, 0.32, 0.42, z);
  // TV wall unit
  box(0.4, 0.42, 2.0, M.graphite, W - 0.4, 0, 1.0);
  box(0.04, 0.72, 1.28, M.screen, W - 0.07, 1.05, 1.4);
  // artworks echoing the renders
  const art = (tex, w, h, x, y, z, rotY) => {
    const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.03), M.graphite);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    pic.position.z = 0.017; fr.add(pic); fr.position.set(x, y, z); fr.rotation.y = rotY; fr.castShadow = true; root.add(fr);
  };
  art(artTex(12), 1.05, 1.35, W - 0.02, 2.75, 2.0, -Math.PI / 2);
  art(artTex(200), 0.7, 0.9, W - 0.02, 3.2, 3.35, -Math.PI / 2);
  art(artTex(40), 0.8, 1.0, 1.65, G + 1.35, D - 0.02, Math.PI);

  /* ---------------- kitchen & dining */
  box(0.62, 0.9, 2.0, M.graphite, 0, 0, 4.4);
  box(0.64, 0.04, 2.0, M.slab, 0, 0.9, 4.4);
  box(0.36, 0.7, 2.0, M.graphite, 0, 1.5, 4.4);
  box(0.02, 0.56, 2.0, new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.25 }), 0.005, 0.94, 4.4, root, { cast: false });
  cyl(0.015, 0.015, 0.25, M.steel, 0.32, 0.94, 5.45, 8);

  // lights over the table and the sofa
  const lampGroup = new THREE.Group(); root.add(lampGroup);
  const lampLights = [];
  for (const [x, z, y] of [[0.75, 3.75, 2.05], [1.15, 3.75, 2.25], [1.75, 1.8, 2.75]]) {
    cyl(0.004, 0.004, H - y, M.steel, x, y + 0.2, z, 4, lampGroup);
    const pl = new THREE.PointLight(0xffcf96, 0, 7, 1.6); pl.position.set(x, y - 0.05, z); lampGroup.add(pl); lampLights.push(pl);
    lampGroup.userData[`${x},${z}`] = [x, y, z];
  }
  const reading = new THREE.PointLight(0xffd7a8, 0, 4, 1.8); reading.position.set(1.2, G + 1.5, 9.5); root.add(reading); lampLights.push(reading);
  const hall = new THREE.PointLight(0xffe2c0, 0, 4, 1.8); hall.position.set(2.1, G - 0.4, 9.3); root.add(hall); lampLights.push(hall);

  /* ---------------- under the gallery: bathroom, hall, wardrobe */
  const bh = G - SLAB;
  box(0.08, bh, BZ1 - BZ0 - 0.9, M.plasterShort, BX, 0, BZ0 + 0.9);
  box(0.08, bh, 0.1, M.plasterShort, BX, 0, BZ0);
  box(0.08, bh - 2.05, 0.8, M.plasterShort, BX, 2.05, BZ0 + 0.1);
  box(BX, bh, 0.08, M.plasterShort, 0, 0, BZ0 - 0.08);
  box(BX, bh, 0.08, M.plasterShort, 0, 0, BZ1);
  box(0.85, 0.02, 0.85, M.tile, 0.05, 0, BZ0 + 0.05);
  box(0.02, 2.0, 0.85, M.glass, 0.9, 0, BZ0 + 0.05);
  box(0.45, 0.15, 0.7, M.wood, 0.05, 0.75, 8.4);
  soft(0.4, 0.12, 0.45, 0.05, M.white, 0.08, 0.88, 8.52);
  soft(0.4, 0.4, 0.55, 0.12, M.white, 0.05, 0, 9.5);
  box(0.55, 2.2, BZ1 - 7.3 + 0.5, M.white, W - 0.55, 0, 7.3);
  for (let z = 7.3; z < BZ1 + 0.4; z += 0.6) box(0.01, 2.1, 0.005, M.graphite, W - 0.56, 0.05, z, root, { cast: false });
  box(0.9, 2.05, 0.06, M.graphite, 1.75, 0, D - 0.04);
  cyl(0.012, 0.012, 0.2, M.steel, 1.85, 1.0, D - 0.1, 8).rotation.z = Math.PI / 2;

  /* ---------------- gallery: bedroom & desk */
  box(1.6, 0.25, 2.05, M.wood, 0.45, G, 8.6);
  soft(1.58, 0.22, 2.0, 0.06, M.linen, 0.46, G + 0.25, 8.62);
  soft(1.62, 0.06, 0.95, 0.03, M.olive, 0.44, G + 0.45, 8.65);
  soft(1.6, 0.7, 0.12, 0.05, M.fabric, 0.45, G + 0.25, D - 0.14);
  soft(0.5, 0.15, 0.34, 0.07, M.linen, 0.58, G + 0.47, D - 0.55);
  soft(0.5, 0.15, 0.34, 0.07, M.linen, 1.42, G + 0.47, D - 0.55);
  box(1.1, 0.03, 0.55, M.wood, 0.05, G + 0.74, 6.75);
  box(0.03, 0.74, 0.5, M.steel, 0.1, G, 6.77); box(0.03, 0.74, 0.5, M.steel, 1.1, G, 6.77);

  /* ---------------- daylight */
  const hemi = new THREE.HemisphereLight(0xdfe8f0, 0x6b5a48, 0.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2bd, 3.4);
  sun.position.set(-3, 9, -9); sun.target.position.set(W / 2, 0, 4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  // soft bounce from the window
  const bounce = new THREE.PointLight(0xdfe9f5, 1.4, 9, 1.4); bounce.position.set(W / 2, 2.6, 1.0); scene.add(bounce);

  /* ---------------- CC0 furniture (Poly Haven) */
  const gltf = new GLTFLoader();
  const place = (name, { x, z, y = 0, rotY = 0, height, scale = 1, parent = root }) => new Promise(res => {
    gltf.load(`assets/models/${name}/${name}.gltf`, g => {
      const o = g.scene;
      o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
      o.rotation.y = rotY;
      if (height) { const b = new THREE.Box3().setFromObject(o); scale = height / (b.max.y - b.min.y); }
      o.scale.setScalar(scale);
      const b = new THREE.Box3().setFromObject(o);
      o.position.set(x - (b.min.x + b.max.x) / 2, y - b.min.y, z - (b.min.z + b.max.z) / 2);
      parent.add(o); res(o);
    }, undefined, () => res(null));
  });
  const furniture = Promise.all([
    place('mid_century_lounge_chair', { x: 1.15, z: 0.75, rotY: Math.PI * 0.82 }),
    place('coffee_table_round_01', { x: 1.75, z: 1.85, scale: 0.62 }),
    place('wooden_table_02', { x: 0.95, z: 3.72, rotY: Math.PI / 2, scale: 1.05 }),
    place('modern_arm_chair_01', { x: 1.5, z: 3.72, rotY: -Math.PI / 2, scale: 0.92 }),
    place('potted_plant_01', { x: 0.32, z: 0.38, height: 1.55 }),
    place('potted_plant_02', { x: 2.9, z: 0.45, height: 0.7 }),
    place('potted_plant_02', { x: 2.95, z: 7.0, y: G, height: 0.55 }),
    place('throw_pillows_01', { x: 0.42, z: 1.95, y: 0.5, rotY: Math.PI / 2, scale: 0.8 }),
    ...[[0.75, 3.75, 2.05], [1.15, 3.75, 2.25], [1.75, 1.8, 2.75]].map(([x, z, y]) => place('modern_ceiling_lamp_01', { x, z, y: y - 0.22, height: 0.5, parent: lampGroup })),
  ]);

  /* ---------------- post-processing: ambient occlusion */
  let composer = null, aoPass = null;
  if (!mobile) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    aoPass = new GTAOPass(scene, camera, 1, 1);
    aoPass.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.2, thickness: 1.2, scale: 1.1, samples: 16 });
    aoPass.blendIntensity = 0.9;
    composer.addPass(aoPass);
    composer.addPass(new OutputPass());
  }

  /* ---------------- time of day */
  let tod = 'day';
  function setTime(t) {
    tod = t;
    const eve = t === 'evening';
    backdropMat.map = eve ? viewEve : viewDay; backdropMat.needsUpdate = true;
    sun.intensity = eve ? 0.15 : 3.4; sun.color.set(eve ? 0x8fa6d6 : 0xffe2bd);
    hemi.intensity = eve ? 0.12 : 0.6; hemi.color.set(eve ? 0x5b6d93 : 0xdfe8f0);
    bounce.intensity = eve ? 0.25 : 1.4; bounce.color.set(eve ? 0x6f86b8 : 0xdfe9f5);
    scene.environmentIntensity = eve ? 0.12 : 0.5;
    lampLights.forEach((l, i) => l.intensity = eve ? (i < 3 ? 3.2 : 2.2) : 0);
    renderer.toneMappingExposure = eve ? 1.25 : 1.0;
    lampGroup.traverse(o => { if (o.isMesh && o.material && o.material.name && /glass|bulb|shade/i.test(o.material.name)) { o.material.emissive?.set(eve ? 0xffd9a0 : 0x000000); o.material.emissiveIntensity = eve ? 2 : 0; } });
  }

  /* ---------------- controls */
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(W / 2, 1.5, D / 2);
  orbit.enableDamping = true; orbit.dampingFactor = 0.08;
  orbit.minDistance = 4; orbit.maxDistance = 26; orbit.maxPolarAngle = Math.PI * 0.48;
  const ORBIT_HOME = new THREE.Vector3(W / 2 + 9.5, 9.5, -3.5);
  camera.position.copy(ORBIT_HOME);

  let mode = 'orbit';
  const walker = { x: 2.1, z: 4.4, y: 0, yaw: 0.15, pitch: -0.08 };
  const keys = new Set();

  function groundAt(x, z, cur) {
    if (x > ST.x0 && x < ST.x1 && z > ST.z0 && z < ST.z1) return ((z - ST.z0) / (ST.z1 - ST.z0)) * G;
    if (z >= GZ) return Math.abs(cur - G) < Math.abs(cur) ? G : 0;
    return 0;
  }
  function blocked(x, z, y) {
    if (x < R || x > W - R || z < R || z > D - R) return true;
    if (y < 0.5) {
      if (x < BX + R && z > BZ0 - R && z < BZ1 + 0.08 + R) return true;
      if (x < 0.62 + R && z > 4.4 - R && z < 6.4 + R) return true;
      if (x > W - 0.55 - R && z > 7.3 - R) return true;
      if (x < 0.99 + R && z > 0.8 - R && z < 2.8 + R) return true;
      if (x > W - 0.4 - R && z > 1.0 - R && z < 3.0 + R) return true;
      if (x < 1.5 + R && z > 3.35 - R && z < 4.1 + R) return true;
    } else if (y > G - 0.3) {
      if (x < 2.05 + R && z > 8.6 - R) return true;
    }
    return false;
  }
  function tryMove(nx, nz) {
    const ny = groundAt(nx, nz, walker.y);
    if (Math.abs(ny - walker.y) > 0.45) return false;
    if (blocked(nx, nz, ny)) return false;
    walker.x = nx; walker.z = nz; walker.y = ny;
    return true;
  }

  let drag = null, tween = null;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', e => { if (mode === 'walk') { drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); } });
  el.addEventListener('pointermove', e => {
    if (!drag || mode !== 'walk') return;
    walker.yaw += (e.clientX - drag.x) * 0.0042;
    walker.pitch = THREE.MathUtils.clamp(walker.pitch + (e.clientY - drag.y) * 0.0035, -1.1, 1.1);
    drag.x = e.clientX; drag.y = e.clientY; tween = null;
  });
  el.addEventListener('pointerup', () => drag = null);
  el.addEventListener('wheel', e => { if (mode === 'walk') { e.preventDefault(); stepForward(-Math.sign(e.deltaY) * 0.35); } }, { passive: false });
  const sceneEl = container.closest('.scene');
  addEventListener('keydown', e => {
    if (!sceneEl.classList.contains('is-active') || mode !== 'walk' || e.target.closest('input, textarea')) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft'].includes(e.code)) { keys.add(e.code); e.preventDefault(); tween = null; }
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  function stepForward(d) {
    const fx = -Math.sin(walker.yaw), fz = -Math.cos(walker.yaw);
    for (let i = 0; i < 6; i++) if (!tryMove(walker.x + fx * d / 6, walker.z + fz * d / 6)) { tryMove(walker.x + fx * d / 6, walker.z) || tryMove(walker.x, walker.z + fz * d / 6); }
  }

  /* ---------------- UI wiring */
  const help = document.getElementById('loft-help');
  const dot = document.getElementById('minimap-dot');
  const levelCap = document.getElementById('minimap-level');
  const segBtns = [...document.querySelectorAll('.seg-btn[data-mode]')];
  const todBtns = [...document.querySelectorAll('.seg-btn[data-tod]')];
  function setMode(m) {
    mode = m;
    segBtns.forEach(b => b.classList.toggle('is-on', b.dataset.mode === m));
    orbit.enabled = m === 'orbit';
    help.textContent = m === 'orbit'
      ? 'Táhnutím otáčíte, kolečkem přibližujete. Čísla v modelu otevřou vizualizaci místa.'
      : 'Chůze: W A S D nebo šipky, rozhlížení táhnutím myši. Na mobilu použijte tlačítka místností.';
    walls.forEach(w => w.obj.visible = true); ceiling.visible = true;
    camera.fov = m === 'orbit' ? 50 : 72; camera.updateProjectionMatrix();
    if (m === 'orbit') { camera.position.copy(ORBIT_HOME); orbit.target.set(W / 2, 1.5, D / 2); camera.up.set(0, 1, 0); camera.lookAt(orbit.target); orbit.update(); }
    dot.style.display = m === 'walk' ? '' : 'none';
    levelCap.textContent = m === 'walk' ? (walker.y > 1 ? 'Galerie' : 'Přízemí loftu') : 'Celý loft';
  }
  segBtns.forEach(b => b.addEventListener('click', () => {
    if (b.dataset.mode === 'walk' && mode !== 'walk') teleport(TELEPORTS[0], true);
    setMode(b.dataset.mode);
  }));
  todBtns.forEach(b => b.addEventListener('click', () => { setTime(b.dataset.tod); todBtns.forEach(x => x.classList.toggle('is-on', x === b)); }));

  function teleport(t, instant = false) {
    const from = { ...walker };
    const to = { x: t.pos[0], z: t.pos[2], y: t.pos[1], yaw: t.yaw, pitch: t.pitch };
    let dy = to.yaw - from.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); to.yaw = from.yaw + dy;
    if (instant || mode !== 'walk') { Object.assign(walker, to); return; }
    tween = { from, to, t: 0, start: performance.now() };
  }
  const goTo = (label, instant) => { const t = TELEPORTS.find(x => x.label === label) || TELEPORTS[0]; if (mode !== 'walk') { teleport(t, true); setMode('walk'); } else teleport(t, instant); };
  const tp = document.getElementById('teleports');
  TELEPORTS.forEach(t => { const b = document.createElement('button'); b.textContent = t.label; b.addEventListener('click', () => goTo(t.label)); tp.append(b); });

  const hsLayer = document.getElementById('loft-hotspots');
  HOTSPOTS.forEach(h => {
    const b = document.createElement('button');
    b.className = 'lhs';
    b.innerHTML = `<span class="hs-num">${h.n}</span><span class="hs-label">${h.label}</span>`;
    b.setAttribute('aria-label', `${h.label}: otevřít vizualizaci`);
    b.addEventListener('click', () => openViewer(h.img, h.label, () => goTo(h.tp)));
    h.el = b; h.v = new THREE.Vector3(...h.p);
    hsLayer.append(b);
  });

  /* ---------------- loop */
  function resize() {
    const r = container.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    composer?.setSize(r.width, r.height);
    camera.aspect = r.width / Math.max(r.height, 1); camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize(); setMode('orbit'); setTime('day');

  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!sceneEl.classList.contains('is-active')) return;
    if (mode === 'orbit') {
      orbit.update();
      for (const w of walls) { tmp.copy(camera.position).sub(w.center); w.obj.visible = tmp.dot(w.normal) < 0; }
      ceiling.visible = camera.position.y < H;
    } else {
      if (tween) {
        tween.t = Math.min(1, (performance.now() - tween.start) / 1100);
        const k = ease(tween.t);
        for (const key of ['x', 'z', 'y', 'yaw', 'pitch']) walker[key] = tween.from[key] + (tween.to[key] - tween.from[key]) * k;
        if (tween.t >= 1) tween = null;
      } else {
        const sp = (keys.has('ShiftLeft') ? 2.6 : 1.5) * dt;
        if (keys.has('ArrowLeft')) walker.yaw += 1.8 * dt;
        if (keys.has('ArrowRight')) walker.yaw -= 1.8 * dt;
        let f = 0, s = 0;
        if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
        if (keys.has('KeyA')) s -= 1;
        if (keys.has('KeyD')) s += 1;
        if (f || s) {
          const fx = -Math.sin(walker.yaw), fz = -Math.cos(walker.yaw);
          const dx = (fx * f - fz * s) * sp, dz = (fz * f + fx * s) * sp;
          if (!tryMove(walker.x + dx, walker.z + dz)) { tryMove(walker.x + dx, walker.z) || tryMove(walker.x, walker.z + dz); }
        }
      }
      camera.position.set(walker.x, walker.y + EYE, walker.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.set(walker.pitch, walker.yaw, 0);
      dot.style.left = ((145 + (walker.x / W) * 113) / 400 * 100) + '%';
      dot.style.top = ((58 + (walker.z / D) * 387) / 490 * 100) + '%';
      dot.style.setProperty('--rot', (-walker.yaw * 180 / Math.PI) + 'deg');
      levelCap.textContent = walker.y > 1.2 ? 'Galerie' : 'Přízemí loftu';
    }
    const r = container.getBoundingClientRect();
    for (const h of HOTSPOTS) {
      tmp.copy(h.v).project(camera);
      const hide = tmp.z > 1 || (mode === 'walk' && camera.position.distanceTo(h.v) < 0.6) || Math.abs(tmp.x) > 1.05 || Math.abs(tmp.y) > 1.05;
      h.el.classList.toggle('is-hidden', hide);
      if (!hide) { h.el.style.left = ((tmp.x + 1) / 2 * r.width) + 'px'; h.el.style.top = ((1 - tmp.y) / 2 * r.height) + 'px'; }
    }
    composer ? composer.render() : renderer.render(scene, camera);
  });

  await furniture;
  setTime(tod);
  loading.remove();
  return {
    enter(label = 'Vstup') { goTo(label, true); },
    debug: () => ({ ...walker, mode, cam: camera.position.toArray(), rot: [camera.rotation.x, camera.rotation.y, camera.rotation.order] }),
    setMode,
  };
}
