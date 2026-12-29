/* models3d.js - Out Run 3D model factory (uses global THREE from three.min.js).
 * Every model faces forward along -Z and rests on y = 0 (tires/base at ground).
 * Materials are shared/cached so thousands of props stay cheap at 60fps.
 */
(function () {
  'use strict';

  /* ---------- shared materials ---------- */
  function mat(color, roughness, metalness, extra) {
    return new THREE.MeshStandardMaterial(Object.assign(
      { color: color, roughness: roughness, metalness: metalness }, extra || {}));
  }
  var cache = {};
  function cached(color, roughness, metalness, extra) {
    var k = color + '|' + roughness + '|' + metalness;
    if (!cache[k]) cache[k] = mat(color, roughness, metalness, extra);
    return cache[k];
  }

  var MAT = {
    tire: mat(0x181c21, 0.85, 0.05),
    rim: mat(0xaeb5bd, 0.35, 0.7),
    glass: mat(0x1b2a34, 0.2, 0.15),
    dark: mat(0x24282e, 0.7, 0.15),
    chrome: mat(0xcfd3d8, 0.25, 0.9),
    white: mat(0xf1f3f5, 0.6, 0.05),
    metal: mat(0x8f959c, 0.35, 0.8),
    red: mat(0xd2261f, 0.45, 0.35),
    green: mat(0x2f7d4f, 0.5, 0.25),
    tail: mat(0x7c1410, 0.4, 0.1, { emissive: 0xff2d22, emissiveIntensity: 1.1 }),
    headlamp: mat(0x3a3f45, 0.4, 0.2, { emissive: 0xfff1cf, emissiveIntensity: 0.9 }),
    trunk: mat(0x7b5a38, 0.85, 0.05),
    frond: mat(0x2f7d46, 0.7, 0.05),
    coconut: mat(0x6b5233, 0.8, 0.05),
    stone: [mat(0x9a8f7c, 0.9, 0.05, { flatShading: true }),
           mat(0xb2a184, 0.9, 0.05, { flatShading: true }),
           mat(0x87796a, 0.9, 0.05, { flatShading: true })]
  };

  /* Soft diffused radial + dual-cone headlight scatter texture (no hard polygon edges) */
  function createHeadlightTexture() {
    var c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    var ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    function drawGlow(cx, cy, rx, ry, stops) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx, ry);
      var g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 1. Wide soft ambient scatter haze ahead of the car
    drawGlow(128, 148, 118, 108, [
      [0.0, 'rgba(255, 240, 200, 0.30)'],
      [0.4, 'rgba(255, 232, 185, 0.16)'],
      [0.75, 'rgba(255, 224, 170, 0.05)'],
      [1.0, 'rgba(255, 220, 160, 0.0)']
    ]);
    // 2. Left and right diffused low-beam scatter pools merging at center
    [-26, 26].forEach(function (ox) {
      drawGlow(128 + ox, 182, 64, 72, [
        [0.0, 'rgba(255, 248, 226, 0.42)'],
        [0.45, 'rgba(255, 238, 198, 0.20)'],
        [0.8, 'rgba(255, 228, 180, 0.05)'],
        [1.0, 'rgba(255, 220, 165, 0.0)']
      ]);
    });
    // 3. Warm near-bumper core glow
    drawGlow(128, 226, 46, 28, [
      [0.0, 'rgba(255, 252, 240, 0.55)'],
      [0.5, 'rgba(255, 244, 214, 0.22)'],
      [1.0, 'rgba(255, 235, 195, 0.0)']
    ]);

    // Fade bottom edge right at the bumper so it blends seamlessly from the lenses
    ctx.globalCompositeOperation = 'destination-in';
    var mask = ctx.createLinearGradient(0, 0, 0, 256);
    mask.addColorStop(0.0, 'rgba(255,255,255,0)');
    mask.addColorStop(0.18, 'rgba(255,255,255,0.65)');
    mask.addColorStop(0.55, 'rgba(255,255,255,1)');
    mask.addColorStop(0.92, 'rgba(255,255,255,0.85)');
    mask.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, 256, 256);

    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  MAT.beam = new THREE.MeshBasicMaterial({
    map: createHeadlightTexture(),
    color: 0xfff3d4,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });

  var SEDAN_COLORS = [0x2d6fa3, 0xc7ced6, 0xd8a632, 0x2a8a8a];
  var CONTAINER_COLORS = [0x0088e8, 0xc2382b, 0x2c7a4b, 0xd89e24, 0xe6ebf0, 0x234c7d];
  var RIDER_PALETTE = [[0x2b3a55, 0xf2f4f6], [0x8c2f2f, 0x1d2430], [0x2f6b46, 0xd8a632]];

  /* ---------- primitives ---------- */
  function box(w, h, d, m) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); }
  function cyl(r, h, m, seg) { return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg || 12), m); }
  function sph(r, m, seg) { return new THREE.Mesh(new THREE.SphereGeometry(r, seg || 10, seg || 10), m); }

  function wheel(r, w) {
    var t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), MAT.tire);
    t.rotation.z = Math.PI / 2;                       // axle across X
    var hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, w + 0.02, 10), MAT.rim);
    t.add(hub);
    return t;
  }
  function addWheels(g, list) {                       // list of [x, z, radius, width]
    var wheels = [];
    list.forEach(function (p) {
      var w = wheel(p[2], p[3]);
      w.position.set(p[0], p[2], p[1]);               // tire rests on y = 0
      g.add(w); wheels.push(w);
    });
    g.userData.wheels = wheels;
    return wheels;
  }
  function addTailLights(g, list) {                   // list of [w, h, d, x, y, z]
    var lights = [];
    list.forEach(function (p) {
      var m = box(p[0], p[1], p[2], MAT.tail);
      m.position.set(p[3], p[4], p[5]);
      g.add(m); lights.push(m);
    });
    g.userData.tailLights = lights;
    return lights;
  }

  /* ---------- 1. player car (Bob-modeled Model 3 Performance / MINI Cooper S Convertible) ---------- */
  function createPlayerCar(carId) {
    var id = carId || 'model3';
    var isMini = (id === 'mini');
    var g = new THREE.Group();
    if (typeof window.buildBobGLBGroup === 'function' && window.PLAYER_CAR_GLBS) {
      var opts = isMini
        ? { paintColor: '#95a5b8', paintEmissive: '#2e3947' }
        : { paintColor: '#7fa3c9', paintEmissive: '#273d58' };
      var bobCar = window.buildBobGLBGroup(id, opts);
      g.add(bobCar);
      g.userData.wheels = [];
      g.userData.paintMats = bobCar.userData.paintMats || [];
      if (bobCar.userData.tailLights && bobCar.userData.tailLights.length > 0) {
        g.userData.tailLights = bobCar.userData.tailLights;
      } else {
        addTailLights(g, [[0.34, 0.14, 0.05, -0.64, 0.78, 2.26], [0.34, 0.14, 0.05, 0.64, 0.78, 2.26]]);
      }
    } else {
      var body = box(2.1, 0.38, 4.3, MAT.red); body.position.y = 0.30; g.add(body);
      addTailLights(g, [[0.34, 0.16, 0.06, -0.75, 0.42, 2.14], [0.34, 0.16, 0.06, 0.75, 0.42, 2.14]]);
      addWheels(g, [[-0.98, -1.45, 0.34, 0.24], [0.98, -1.45, 0.34, 0.24],
                    [-0.98, 1.55, 0.34, 0.24], [0.98, 1.55, 0.34, 0.24]]);
    }

    /* low, wide diffused headlight glow hugging the asphalt */
    var beam = new THREE.Mesh(new THREE.PlaneGeometry(15.5, 19.0), MAT.beam.clone());
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(0, 0.07, isMini ? -11.0 : -11.4);
    g.add(beam);

    var spot = new THREE.SpotLight(0xfff1cf, 1.0, 28, 0.62, 0.9, 1.3);
    spot.position.set(0, isMini ? 0.56 : 0.45, isMini ? -1.95 : -2.25);
    var target = new THREE.Object3D(); target.position.set(0, 0, -14);
    g.add(target); spot.target = target; g.add(spot);

    var headlights = [beam, spot];
    headlights.beam = beam; headlights.light = spot;
    g.userData.headlights = headlights;

    /* 3D energy shield dome (hidden until hammer pickup collected) */
    var shieldGroup = new THREE.Group();
    shieldGroup.position.set(0, isMini ? 0.62 : 0.56, 0.05);
    shieldGroup.visible = false;
    var shellGeo = new THREE.SphereGeometry(1, 24, 16);
    var shellMat = new THREE.MeshBasicMaterial({
      color: 0x38d9ff, transparent: true, opacity: 0.24,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
    });
    var shellMesh = new THREE.Mesh(shellGeo, shellMat);
    shellMesh.scale.set(isMini ? 1.36 : 1.48, isMini ? 1.02 : 0.92, isMini ? 2.28 : 2.58);
    shieldGroup.add(shellMesh);

    var wireMat = new THREE.MeshBasicMaterial({
      color: 0x9ef4ff, transparent: true, opacity: 0.26, wireframe: true,
      depthWrite: false, blending: THREE.AdditiveBlending
    });
    var wireMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), wireMat);
    wireMesh.scale.set(isMini ? 1.40 : 1.52, isMini ? 1.06 : 0.96, isMini ? 2.34 : 2.64);
    shieldGroup.add(wireMesh);

    var shieldRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe066, transparent: true, opacity: 0.45,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
    });
    var shieldRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.05, 8, 32), shieldRingMat);
    shieldRing.rotation.x = Math.PI / 2;
    shieldRing.scale.set(1.0, 1.68, 1.0);
    shieldRing.position.y = -0.22;
    shieldGroup.add(shieldRing);

    g.add(shieldGroup);
    g.userData.shield = {
      group: shieldGroup, shellMat: shellMat, wireMat: wireMat,
      wireMesh: wireMesh, ring: shieldRing, ringMat: shieldRingMat
    };
    return g;
  }

  /* ---------- 2. Bob-modeled American Crew-Cab Pickup (randomized colors) ---------- */
  var PICKUP_LIVERIES = [
    { color: '#edf1f5', emissive: '#38404a' }, // Summit White
    { color: '#c42222', emissive: '#470c0c' }, // Crimson Red
    { color: '#244e8a', emissive: '#0c1c38' }, // Deep Blue
    { color: '#2b5e3b', emissive: '#0e2416' }, // Forest Green
    { color: '#c99b38', emissive: '#42320e' }, // Desert Gold
    { color: '#39404a', emissive: '#14181e' }  // Gunmetal
  ];

  function recolorPickup(g, colorIdx) {
    if (!g || !g.userData || !g.userData.paintMats) return;
    var idx = (colorIdx !== undefined) ? (colorIdx % PICKUP_LIVERIES.length) : Math.floor(Math.random() * PICKUP_LIVERIES.length);
    var liv = PICKUP_LIVERIES[idx];
    g.userData.paintMats.forEach(function (mat) {
      mat.color.set(liv.color);
      mat.emissive.set(liv.emissive);
      mat.emissiveIntensity = 0.34;
    });
  }

  function createPickup(colorIdx) {
    var g = new THREE.Group();
    var idx = (colorIdx !== undefined) ? (colorIdx % PICKUP_LIVERIES.length) : Math.floor(Math.random() * PICKUP_LIVERIES.length);
    var liv = PICKUP_LIVERIES[idx];
    if (typeof window.buildBobGLBGroup === 'function' && window.PLAYER_CAR_GLBS && window.PLAYER_CAR_GLBS.pickup) {
      var bobPickup = window.buildBobGLBGroup('pickup', { paintColor: liv.color, paintEmissive: liv.emissive });
      g.add(bobPickup);
      g.userData.wheels = [];
      g.userData.paintMats = bobPickup.userData.paintMats || [];
      g.userData.tailLights = bobPickup.userData.tailLights || [];
      return g;
    }
    var fallback = box(2.0, 1.8, 5.2, cached(0xedf1f5, 0.4, 0.2)); fallback.position.y = 0.9; g.add(fallback);
    return g;
  }

  /* ---------- 3. Bob-modeled Modern 4-Door Sedan (randomized colors) ---------- */
  var SEDAN_LIVERIES = [
    { color: '#d4421a', emissive: '#4d1608' }, // Molten Orange-Red
    { color: '#eef2f6', emissive: '#3a424d' }, // Pearl White
    { color: '#2b6cb8', emissive: '#0e2647' }, // Ocean Blue
    { color: '#b4bcc6', emissive: '#343940' }, // Metallic Silver
    { color: '#288a56', emissive: '#0c331e' }, // Emerald Green
    { color: '#e0b224', emissive: '#4a3a08' }  // Sunburst Yellow
  ];

  function recolorSedan(g, colorIdx) {
    if (!g || !g.userData || !g.userData.paintMats) return;
    var idx = (colorIdx !== undefined) ? (colorIdx % SEDAN_LIVERIES.length) : Math.floor(Math.random() * SEDAN_LIVERIES.length);
    var liv = SEDAN_LIVERIES[idx];
    g.userData.paintMats.forEach(function (mat) {
      mat.color.set(liv.color);
      mat.emissive.set(liv.emissive);
      mat.emissiveIntensity = 0.34;
    });
  }

  function createSedan(colorIdx) {
    var g = new THREE.Group();
    var idx = (colorIdx !== undefined) ? (colorIdx % SEDAN_LIVERIES.length) : Math.floor(Math.random() * SEDAN_LIVERIES.length);
    var liv = SEDAN_LIVERIES[idx];
    if (typeof window.buildBobGLBGroup === 'function' && window.PLAYER_CAR_GLBS && window.PLAYER_CAR_GLBS.sedan) {
      var bobSedan = window.buildBobGLBGroup('sedan', { paintColor: liv.color, paintEmissive: liv.emissive });
      g.add(bobSedan);
      g.userData.wheels = [];
      g.userData.paintMats = bobSedan.userData.paintMats || [];
      g.userData.tailLights = bobSedan.userData.tailLights || [];
      return g;
    }
    var fallback = box(1.8, 0.9, 4.2, cached(0xd4421a, 0.4, 0.3)); fallback.position.y = 0.5; g.add(fallback);
    return g;
  }

  /* ---------- 4. Bob-modeled sport bike + crouched rider (randomized racing liveries) ---------- */
  var MOTO_LIVERIES = [
    { color: '#e02428', emissive: '#4d0c0d' }, // Grand Prix Red
    { color: '#2472e0', emissive: '#0c2754' }, // Racing Blue
    { color: '#28c25a', emissive: '#0c401d' }, // Kawasaki Lime Green
    { color: '#f2c422', emissive: '#4f3c08' }, // Ducati Yellow
    { color: '#f0f4f8', emissive: '#3a424d' }, // Pearl White
    { color: '#ff6e1a', emissive: '#542006' }  // Racing Orange
  ];

  function recolorMotorcycle(g, colorIdx) {
    if (!g || !g.userData || !g.userData.paintMats) return;
    var idx = (colorIdx !== undefined) ? (colorIdx % MOTO_LIVERIES.length) : Math.floor(Math.random() * MOTO_LIVERIES.length);
    var liv = MOTO_LIVERIES[idx];
    g.userData.paintMats.forEach(function (mat) {
      mat.color.set(liv.color);
      mat.emissive.set(liv.emissive);
      mat.emissiveIntensity = 0.34;
    });
  }

  function createMotorcycle(colorIdx) {
    var g = new THREE.Group();
    var idx = (colorIdx !== undefined) ? (colorIdx % MOTO_LIVERIES.length) : Math.floor(Math.random() * MOTO_LIVERIES.length);
    var liv = MOTO_LIVERIES[idx];
    if (typeof window.buildBobGLBGroup === 'function' && window.PLAYER_CAR_GLBS && window.PLAYER_CAR_GLBS.sportbike) {
      var bobBike = window.buildBobGLBGroup('sportbike', { paintColor: liv.color, paintEmissive: liv.emissive });
      bobBike.scale.setScalar(1.18);
      g.add(bobBike);
      g.userData.wheels = [];
      g.userData.paintMats = bobBike.userData.paintMats || [];
      g.userData.tailLights = bobBike.userData.tailLights || [];
      return g;
    }
    var pal = RIDER_PALETTE[(colorIdx || 0) % 3];
    addWheels(g, [[0, 0.85, 0.32, 0.22], [0, -0.95, 0.30, 0.12]]);
    var fairing = box(0.5, 0.42, 0.8, cached(0xd2261f, 0.45, 0.35));
    fairing.position.set(0, 0.62, -0.55); g.add(fairing);
    return g;
  }

  /* ---------- 4b. Bob-modeled classic VW T1 Microbus (randomized two-tone liveries) ---------- */
  var VAN_LIVERIES = [
    { color: '#215734', emissive: '#0a2112' }, // Forest Green
    { color: '#c82b29', emissive: '#470d0c' }, // Vintage Red
    { color: '#2c6fb3', emissive: '#0e2845' }, // Surf Blue
    { color: '#d9a426', emissive: '#4a3608' }, // Mustard Yellow
    { color: '#d96226', emissive: '#4a1e08' }, // Sunset Orange
    { color: '#248c84', emissive: '#0a3330' }  // Retro Teal
  ];

  function recolorVan(g, colorIdx) {
    if (!g || !g.userData || !g.userData.paintMats) return;
    var idx = (colorIdx !== undefined) ? (colorIdx % VAN_LIVERIES.length) : Math.floor(Math.random() * VAN_LIVERIES.length);
    var liv = VAN_LIVERIES[idx];
    g.userData.paintMats.forEach(function (mat) {
      mat.color.set(liv.color);
      mat.emissive.set(liv.emissive);
      mat.emissiveIntensity = 0.34;
    });
  }

  function createVan(colorIdx) {
    var g = new THREE.Group();
    var idx = (colorIdx !== undefined) ? (colorIdx % VAN_LIVERIES.length) : Math.floor(Math.random() * VAN_LIVERIES.length);
    var liv = VAN_LIVERIES[idx];
    if (typeof window.buildBobGLBGroup === 'function' && window.PLAYER_CAR_GLBS && window.PLAYER_CAR_GLBS.vwbus) {
      var bobVan = window.buildBobGLBGroup('vwbus', { paintColor: liv.color, paintEmissive: liv.emissive });
      bobVan.scale.setScalar(1.08);
      g.add(bobVan);
      g.userData.wheels = [];
      g.userData.paintMats = bobVan.userData.paintMats || [];
      g.userData.tailLights = bobVan.userData.tailLights || [];
      return g;
    }
    var body = box(1.9, 1.9, 4.3, cached(0x215734, 0.45, 0.2));
    body.position.y = 1.05; g.add(body);
    return g;
  }

  /* ---------- 5. Bob-modeled coconut palm trees (6 distinct height/lean variants, shared GPU buffers) ---------- */
  var palmTemplates = {};
  function createPalmTree(variantIdx) {
    var idx = ((variantIdx !== undefined ? variantIdx : Math.floor(Math.random() * 6)) % 6) + 1;
    var key = 'palm' + idx;
    if (typeof window.buildBobGLBGroup === 'function' && window.PALM_GLBS && window.PALM_GLBS[key]) {
      if (!palmTemplates[key]) {
        var tpl = window.buildBobGLBGroup(window.PALM_GLBS[key]);
        tpl.scale.setScalar(1.08);
        palmTemplates[key] = tpl;
      }
      return palmTemplates[key].clone();
    }
    var g = new THREE.Group();
    var trunk = cyl(0.16, 6.2, MAT.trunk, 6); trunk.position.y = 3.1; g.add(trunk);
    return g;
  }

  /* ---------- 6. Bob-modeled desert & coastal rock formations (6 variants, shared GPU buffers) ---------- */
  var rockTemplates = {};
  var ROCK_SCALES = [1.05, 1.05, 1.05 * 1.5, 1.05 * 1.5, 1.05 * 2.0, 1.05 * 3.0];
  function createRock(variant) {
    var vIdx = (variant !== undefined ? variant : Math.floor(Math.random() * 6)) % 6;
    var key = 'rock' + (vIdx + 1);
    if (typeof window.buildBobGLBGroup === 'function' && window.ROCK_GLBS && window.ROCK_GLBS[key]) {
      if (!rockTemplates[key]) {
        var tpl = window.buildBobGLBGroup(window.ROCK_GLBS[key]);
        tpl.scale.setScalar(ROCK_SCALES[vIdx]);
        rockTemplates[key] = tpl;
      }
      return rockTemplates[key].clone();
    }
    var g = new THREE.Group();
    var m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), MAT.stone[0]);
    m.position.y = 0.5; g.add(m);
    return g;
  }

  /* ---------- 7. corrugated container houses & 4 multi-stack layouts (per-unit random colors) ---------- */
  function buildSingleContainerUnit(colorIdx, withRoof, withDoorWin) {
    var c = CONTAINER_COLORS[(colorIdx !== undefined ? colorIdx : Math.floor(Math.random() * CONTAINER_COLORS.length)) % CONTAINER_COLORS.length];
    var paint = cached(c, 0.52, 0.38), ribMat = cached(Math.floor(((c >> 16) & 255) * 0.78) << 16 | Math.floor(((c >> 8) & 255) * 0.78) << 8 | Math.floor((c & 255) * 0.78), 0.58, 0.42);
    var g = new THREE.Group();
    var body = box(2.5, 2.6, 6.0, paint); body.position.y = 1.30; g.add(body);
    for (var i = 0; i < 10; i++) {                     // corrugated side ribs
      for (var s = -1; s <= 1; s += 2) {
        var rib = box(0.06, 2.38, 0.16, ribMat);
        rib.position.set(s * 1.27, 1.30, -2.5 + i * 0.55); g.add(rib);
      }
    }
    for (var k = 0; k < 4; k++) {                      // corner posts
      var post = box(0.14, 2.62, 0.14, ribMat);
      post.position.set(k & 1 ? 1.22 : -1.22, 1.31, k & 2 ? 2.95 : -2.95); g.add(post);
    }
    for (var d = 0; d < 2; d++) {                      // rear cargo doors & lock rods
      var dx = d ? 0.60 : -0.60;
      var door = box(1.18, 2.40, 0.06, ribMat); door.position.set(dx, 1.30, 3.02); g.add(door);
      var rod = cyl(0.04, 2.32, MAT.chrome, 6); rod.position.set(dx, 1.30, 3.08); g.add(rod);
    }
    if (withDoorWin) {                                 // white louvered door + barred window on both sides
      [-1, 1].forEach(function (s) {
        var sDoor = box(0.06, 2.0, 0.92, MAT.white); sDoor.position.set(s * 1.28, 1.10, 0.9); g.add(sDoor);
        var sWinFrame = box(0.06, 0.90, 1.04, MAT.white); sWinFrame.position.set(s * 1.28, 1.56, -1.1); g.add(sWinFrame);
        var sWinGlass = box(0.075, 0.72, 0.86, MAT.glass); sWinGlass.position.set(s * 1.285, 1.56, -1.1); g.add(sWinGlass);
      });
    }
    if (withRoof) {                                    // slanted corrugated shelter roof canopy
      var roof = box(3.15, 0.10, 6.45, paint);
      roof.position.set(0, 2.86, 0);
      roof.rotation.z = 0.10;
      g.add(roof);
    }
    return g;
  }

  function createContainer(layoutIdx) {
    var layout = (layoutIdx !== undefined ? layoutIdx : Math.floor(Math.random() * 4)) % 4;
    var g = new THREE.Group();
    var pick = function (offset) { return (Math.floor(Math.random() * CONTAINER_COLORS.length) + offset) % CONTAINER_COLORS.length; };
    if (layout === 0) {
      // Layout 1: single container house with slanted roof canopy
      g.add(buildSingleContainerUnit(pick(0), true, true));
    } else if (layout === 1) {
      // Layout 2: 2-container cross-stacked pair
      g.add(buildSingleContainerUnit(pick(0), false, true));
      var top2 = buildSingleContainerUnit(pick(2), false, true);
      top2.position.set(0.2, 2.62, 0.35);
      top2.rotation.y = 0.22;
      g.add(top2);
    } else if (layout === 2) {
      // Layout 3: 3-container stepped stack (2 base + 1 upper)
      var b1 = buildSingleContainerUnit(pick(0), false, false); b1.position.set(-1.35, 0, 0); g.add(b1);
      var b2 = buildSingleContainerUnit(pick(2), false, true);  b2.position.set(1.35, 0, -0.35); g.add(b2);
      var u1 = buildSingleContainerUnit(pick(4), false, true);  u1.position.set(0.0, 2.62, 0.25); g.add(u1);
    } else {
      // Layout 4: 4-container 3-story tower (2 base + 1 mid + 1 top)
      var t1 = buildSingleContainerUnit(pick(0), false, false); t1.position.set(-1.35, 0, 0); g.add(t1);
      var t2 = buildSingleContainerUnit(pick(1), false, true);  t2.position.set(1.35, 0, 0.2); g.add(t2);
      var t3 = buildSingleContainerUnit(pick(3), false, true);  t3.position.set(1.05, 2.62, -0.1); g.add(t3);
      var t4 = buildSingleContainerUnit(pick(5), false, true);  t4.position.set(1.05, 5.24, -0.1); g.add(t4);
    }
    return g;
  }

  /* ---------- 8. glowing spinning hammer pickup ---------- */
  function createGlowDiskTexture() {
    var c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0.0, 'rgba(255, 248, 190, 0.95)');
    g.addColorStop(0.35, 'rgba(255, 210, 75, 0.55)');
    g.addColorStop(0.72, 'rgba(70, 215, 255, 0.22)');
    g.addColorStop(1.0, 'rgba(70, 215, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }
  var GLOW_DISK_TEX = createGlowDiskTexture();

  function createHammerPickup() {
    var g = new THREE.Group();
    var spinGroup = new THREE.Group();
    spinGroup.position.y = 1.05;

    // Tilted hammer assembly for iconic floating silhouette
    var tilt = new THREE.Group();
    tilt.rotation.z = -0.32;
    var handle = cyl(0.09, 1.25, mat(0x9a6234, 0.72, 0.1, { emissive: 0x3a2008, emissiveIntensity: 0.4 }), 10);
    handle.position.y = -0.15;
    tilt.add(handle);
    var collar = cyl(0.13, 0.16, MAT.chrome, 10);
    collar.position.y = 0.34;
    tilt.add(collar);

    var headMat = mat(0xdce6f2, 0.22, 0.85, { emissive: 0xffc940, emissiveIntensity: 0.85 });
    var head = box(0.95, 0.44, 0.44, headMat);
    head.position.y = 0.54;
    tilt.add(head);
    [-1, 1].forEach(function (s) {
      var cap = box(0.10, 0.36, 0.36, headMat);
      cap.position.set(s * 0.51, 0.54, 0);
      tilt.add(cap);
    });
    spinGroup.add(tilt);
    g.add(spinGroup);

    // Glowing tilted energy halo ring
    var ringMat = new THREE.MeshBasicMaterial({
      color: 0xffe266, transparent: true, opacity: 0.72,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
    });
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.055, 8, 28), ringMat);
    ring.position.y = 1.05;
    ring.rotation.x = Math.PI * 0.38;
    g.add(ring);

    // Soft glowing beacon disk hugging the road
    var haloMat = new THREE.MeshBasicMaterial({
      map: GLOW_DISK_TEX, transparent: true, opacity: 0.85,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    var halo = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.08;
    g.add(halo);

    g.userData = { spinGroup: spinGroup, ring: ring, ringMat: ringMat, halo: halo, haloMat: haloMat, headMat: headMat };
    return g;
  }

  /* ---------- 9. 3D glowing launch ramp ---------- */
  function createRampChevronTexture() {
    var c = document.createElement('canvas');
    c.width = 128; c.height = 256;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#2b323c';
    ctx.fillRect(0, 0, 128, 256);
    // Side hazard borders
    ctx.fillStyle = '#ff9f1c';
    ctx.fillRect(0, 0, 12, 256);
    ctx.fillRect(116, 0, 12, 256);
    // Bright upward-pointing launch chevrons
    for (var i = 0; i < 4; i++) {
      var y = 36 + i * 58;
      ctx.strokeStyle = i === 0 ? '#fff3a1' : '#ffb703';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(26, y + 26);
      ctx.lineTo(64, y);
      ctx.lineTo(102, y + 26);
      ctx.stroke();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }
  var RAMP_TEX = createRampChevronTexture();

  function createRamp() {
    var g = new THREE.Group();
    // Wedge profile: low entry at +Z (+3.3), high launch lip at -Z (-3.3, y=1.45)
    var w = 3.4, len = 6.6, h = 1.45;
    var hw = w / 2, hl = len / 2;

    // Sloped deck plane with chevron texture
    var deckLen = Math.hypot(len, h);
    var deckAngle = Math.atan2(h, len);
    var deckMat = new THREE.MeshStandardMaterial({
      map: RAMP_TEX, roughness: 0.45, metalness: 0.2,
      emissive: 0xff9a1f, emissiveMap: RAMP_TEX, emissiveIntensity: 0.65
    });
    var deck = new THREE.Mesh(new THREE.PlaneGeometry(w, deckLen), deckMat);
    deck.rotation.x = -Math.PI / 2 + deckAngle;
    deck.position.set(0, h / 2 + 0.02, 0);
    g.add(deck);

    // Solid wedge sides + vertical launch back face
    var sideShape = new THREE.Shape();
    sideShape.moveTo(hl, 0);
    sideShape.lineTo(-hl, 0);
    sideShape.lineTo(-hl, h);
    sideShape.closePath();
    var wedgeGeo = new THREE.ExtrudeGeometry(sideShape, { depth: w, bevelEnabled: false });
    wedgeGeo.translate(0, 0, -hw);
    wedgeGeo.rotateY(-Math.PI / 2); // map shape X -> +Z so +hl is +Z entry and -hl is -Z lip
    var wedgeMat = cached(0x3a4350, 0.7, 0.3);
    var wedge = new THREE.Mesh(wedgeGeo, wedgeMat);
    g.add(wedge);

    // Glowing lip edge bar at top (-Z) so the jump lip pops visually
    var lipMat = mat(0xffe066, 0.25, 0.3, { emissive: 0xffae22, emissiveIntensity: 1.1 });
    var lip = box(w + 0.08, 0.14, 0.18, lipMat);
    lip.position.set(0, h, -hl + 0.08);
    g.add(lip);

    g.userData = { deckMat: deckMat, lipMat: lipMat };
    return g;
  }

  window.Models3D = {
    createPlayerCar: createPlayerCar,
    createPickup: createPickup, recolorPickup: recolorPickup,
    createSedan: createSedan, recolorSedan: recolorSedan,
    createVan: createVan, recolorVan: recolorVan,
    createMotorcycle: createMotorcycle, recolorMotorcycle: recolorMotorcycle, createPalmTree: createPalmTree,
    createRock: createRock, createContainer: createContainer,
    createHammerPickup: createHammerPickup, createRamp: createRamp, materials: MAT
  };
})();
