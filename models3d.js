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
  var CONTAINER_COLORS = [0xa83c32, 0x2a4c78, 0xc4842b, 0x2c6e58];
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

  /* ---------- 1. player car (red Out Run sports car) ---------- */
  function createPlayerCar() {
    var g = new THREE.Group();
    var body = box(2.1, 0.38, 4.3, MAT.red); body.position.y = 0.30; g.add(body);
    var nose = box(1.95, 0.20, 1.2, MAT.red); nose.position.set(0, 0.22, -1.75); g.add(nose);
    var deck = box(2.0, 0.16, 1.2, MAT.red); deck.position.set(0, 0.56, 1.6); g.add(deck);
    var cabin = box(1.7, 0.44, 1.7, MAT.dark); cabin.position.set(0, 0.82, 0.15); g.add(cabin);
    var roof = box(1.66, 0.06, 1.5, MAT.dark); roof.position.set(0, 1.07, 0.2); g.add(roof);
    var wshield = box(1.62, 0.44, 0.05, MAT.glass);
    wshield.rotation.x = -0.62; wshield.position.set(0, 0.72, -0.78); g.add(wshield);
    [-1, 1].forEach(function (s) {
      var sw = box(0.05, 0.24, 1.2, MAT.glass); sw.position.set(s * 0.86, 0.82, 0.2); g.add(sw);
    });
    for (var i = 0; i < 5; i++) {                     // rear engine louvers
      var slat = box(1.5, 0.04, 0.06, MAT.dark);
      slat.position.set(0, 0.65, 1.28 + i * 0.15); g.add(slat);
    }
    var plate = box(0.52, 0.16, 0.02, MAT.white); plate.position.set(0, 0.34, 2.16); g.add(plate);
    [-1, 1].forEach(function (s) {
      var b = box(1.9, 0.12, 0.14, MAT.dark);
      b.position.set(0, 0.24, s > 0 ? 2.14 : -2.16); g.add(b);
    });
    addTailLights(g, [[0.34, 0.16, 0.06, -0.75, 0.42, 2.14], [0.34, 0.16, 0.06, 0.75, 0.42, 2.14]]);
    addWheels(g, [[-0.98, -1.45, 0.34, 0.24], [0.98, -1.45, 0.34, 0.24],
                  [-0.98, 1.55, 0.34, 0.24], [0.98, 1.55, 0.34, 0.24]]);

    /* low, wide diffused headlight glow hugging the asphalt */
    var beam = new THREE.Mesh(new THREE.PlaneGeometry(15.5, 19.0), MAT.beam);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(0, 0.07, -11.2);
    g.add(beam);

    var spot = new THREE.SpotLight(0xfff1cf, 1.0, 28, 0.62, 0.9, 1.3);
    spot.position.set(0, 0.34, -2.2);
    var target = new THREE.Object3D(); target.position.set(0, 0, -14);
    g.add(target); spot.target = target; g.add(spot);
    [-1, 1].forEach(function (s) {
      var lens = box(0.3, 0.12, 0.04, MAT.headlamp);
      lens.position.set(s * 0.7, 0.26, -2.18); g.add(lens);
    });
    var headlights = [beam, spot];
    headlights.beam = beam; headlights.light = spot;
    g.userData.headlights = headlights;

    /* 3D energy shield dome (hidden until hammer pickup collected) */
    var shieldGroup = new THREE.Group();
    shieldGroup.position.set(0, 0.56, 0.05);
    shieldGroup.visible = false;
    var shellGeo = new THREE.SphereGeometry(1, 24, 16);
    var shellMat = new THREE.MeshBasicMaterial({
      color: 0x38d9ff, transparent: true, opacity: 0.24,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
    });
    var shellMesh = new THREE.Mesh(shellGeo, shellMat);
    shellMesh.scale.set(1.48, 0.92, 2.58);
    shieldGroup.add(shellMesh);

    var wireMat = new THREE.MeshBasicMaterial({
      color: 0x9ef4ff, transparent: true, opacity: 0.26, wireframe: true,
      depthWrite: false, blending: THREE.AdditiveBlending
    });
    var wireMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), wireMat);
    wireMesh.scale.set(1.52, 0.96, 2.64);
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

  /* ---------- 2. green box truck ---------- */
  function createTruck() {
    var g = new THREE.Group();
    var cab = box(2.4, 2.2, 1.5, MAT.green); cab.position.set(0, 1.55, -2.35); g.add(cab);
    var wind = box(2.1, 0.7, 0.05, MAT.glass); wind.rotation.x = -0.25;
    wind.position.set(0, 2.0, -3.12); g.add(wind);
    var boxBody = box(2.4, 2.4, 4.7, MAT.green); boxBody.position.set(0, 1.65, 0.75); g.add(boxBody);
    var rail = box(2.44, 0.12, 4.74, MAT.dark); rail.position.set(0, 0.55, 0.75); g.add(rail);
    [-1, 1].forEach(function (s) {
      var door = box(1.14, 2.2, 0.06, cached(0x276b43, 0.55, 0.25));
      door.position.set(s * 0.6, 1.65, 3.11); g.add(door);
      var h = box(0.12, 0.22, 0.06, MAT.chrome); h.position.set(s * 0.2, 1.6, 3.16); g.add(h);
    });
    var bumper = box(2.4, 0.22, 0.16, MAT.dark); bumper.position.set(0, 0.62, 3.18); g.add(bumper);
    addTailLights(g, [[0.36, 0.2, 0.08, -0.95, 0.9, 3.16], [0.36, 0.2, 0.08, 0.95, 0.9, 3.16]]);
    addWheels(g, [[-1.1, -2.3, 0.45, 0.28], [1.1, -2.3, 0.45, 0.28],
                  [-1.1, 2.2, 0.45, 0.28], [1.1, 2.2, 0.45, 0.28]]);
    return g;
  }

  /* ---------- 3. passenger sedan ---------- */
  function createSedan(colorIdx) {
    var c = SEDAN_COLORS[(colorIdx || 0) % 4];
    var paint = cached(c, 0.5, 0.3);
    var g = new THREE.Group();
    var body = box(1.8, 0.45, 4.0, paint); body.position.y = 0.36; g.add(body);
    var cabin = box(1.62, 0.42, 1.8, paint); cabin.position.set(0, 0.78, 0.1); g.add(cabin);
    var wind = box(1.5, 0.4, 0.05, MAT.glass); wind.rotation.x = -0.55;
    wind.position.set(0, 0.68, -0.85); g.add(wind);
    var rear = box(1.5, 0.36, 0.05, MAT.glass); rear.rotation.x = 0.45;
    rear.position.set(0, 0.7, 1.0); g.add(rear);
    [-1, 1].forEach(function (s) {
      var sw = box(0.04, 0.26, 1.4, MAT.glass); sw.position.set(s * 0.82, 0.78, 0.1); g.add(sw);
    });
    var plate = box(0.44, 0.14, 0.02, MAT.white); plate.position.set(0, 0.34, 2.01); g.add(plate);
    addTailLights(g, [[0.3, 0.14, 0.05, -0.68, 0.42, 2.0], [0.3, 0.14, 0.05, 0.68, 0.42, 2.0]]);
    addWheels(g, [[-0.85, -1.35, 0.32, 0.22], [0.85, -1.35, 0.32, 0.22],
                  [-0.85, 1.45, 0.32, 0.22], [0.85, 1.45, 0.32, 0.22]]);
    return g;
  }

  /* ---------- 4. sport bike + rider ---------- */
  function createMotorcycle(colorIdx) {
    var pal = RIDER_PALETTE[(colorIdx || 0) % 3];
    var g = new THREE.Group();
    addWheels(g, [[0, 0.85, 0.32, 0.22], [0, -0.95, 0.30, 0.12]]);   // wide rear wheel
    var spine = box(0.22, 0.22, 1.7, MAT.dark); spine.position.set(0, 0.42, -0.05); g.add(spine);
    var seat = box(0.34, 0.12, 0.7, MAT.dark); seat.position.set(0, 0.62, 0.45); g.add(seat);
    var fairing = box(0.5, 0.42, 0.8, cached(0xd2261f, 0.45, 0.35));
    fairing.rotation.x = -0.35; fairing.position.set(0, 0.62, -0.55); g.add(fairing);
    var fork = box(0.14, 0.14, 0.7, MAT.chrome); fork.rotation.x = -0.45;
    fork.position.set(0, 0.45, -0.8); g.add(fork);
    var bars = box(0.8, 0.06, 0.12, MAT.dark); bars.position.set(0, 0.78, -0.62); g.add(bars);
    [-1, 1].forEach(function (s) {                     // twin chrome exhausts
      var ex = cyl(0.07, 1.0, MAT.chrome, 8); ex.rotation.x = Math.PI / 2;
      ex.position.set(s * 0.32, 0.34, 0.35); g.add(ex);
    });
    addTailLights(g, [[0.22, 0.12, 0.05, 0, 0.72, 0.98]]);
    var rider = new THREE.Group();
    var torso = box(0.46, 0.55, 0.28, cached(pal[0], 0.7, 0.1));
    torso.rotation.x = 0.45; torso.position.set(0, 1.02, 0.28); rider.add(torso);
    [-1, 1].forEach(function (s) {
      var arm = box(0.12, 0.12, 0.5, cached(pal[0], 0.7, 0.1));
      arm.rotation.x = 0.7; arm.position.set(s * 0.26, 1.02, -0.18); rider.add(arm);
    });
    var helmet = sph(0.19, cached(pal[1], 0.35, 0.2));
    helmet.position.set(0, 1.36, 0.18); rider.add(helmet);
    [-1, 1].forEach(function (s) {
      var leg = box(0.14, 0.4, 0.14, cached(pal[0], 0.7, 0.1));
      leg.position.set(s * 0.22, 0.62, 0.5); rider.add(leg);
    });
    g.add(rider);
    return g;
  }

  /* ---------- 5. palm tree ---------- */
  function createPalmTree() {
    var g = new THREE.Group();
    var x = 0, h = 0;
    for (var i = 0; i < 8; i++) {                      // curved segmented trunk
      var tilt = 0.02 + i * 0.035;
      var seg = cyl(0.18 - i * 0.012, 0.82, MAT.trunk, 6);
      seg.rotation.z = -tilt;
      seg.position.set(x + Math.sin(tilt) * 0.41, h + Math.cos(tilt) * 0.41, 0);
      g.add(seg);
      x += Math.sin(tilt) * 0.82; h += Math.cos(tilt) * 0.82;
    }
    var crown = new THREE.Group(); crown.position.set(x, h, 0); g.add(crown);
    for (var f = 0; f < 7; f++) {                      // 7 arching fronds
      var fr = new THREE.Group();
      var len = 1.8 + (f % 3) * 0.25;
      var s1 = box(0.16, 0.05, len * 0.5, MAT.frond); s1.rotation.x = -0.22;
      s1.position.z = len * 0.25; fr.add(s1);
      var s2 = box(0.13, 0.04, len * 0.5, MAT.frond); s2.rotation.x = 0.35;
      s2.position.set(0, -0.18, len * 0.75); fr.add(s2);
      fr.rotation.y = f * (Math.PI * 2 / 7); crown.add(fr);
    }
    for (var k = 0; k < 3; k++) {                      // coconuts
      var c = sph(0.12, MAT.coconut, 8);
      c.position.set(Math.cos(k * 2.1) * 0.28, -0.22, Math.sin(k * 2.1) * 0.28);
      crown.add(c);
    }
    return g;
  }

  /* ---------- 6. coastal boulders ---------- */
  function createRock(variant) {
    var g = new THREE.Group();
    var n = 3 + (variant % 3);
    for (var i = 0; i < n; i++) {
      var r = 0.55 + (i % 3) * 0.25, sy = 0.6 + (i % 2) * 0.22;
      var m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), MAT.stone[i % 3]);
      m.scale.set(1.15, sy, 1.05);
      m.rotation.set(i * 0.7, i * 1.1, i * 0.4);
      m.position.set(Math.cos(i * 2.1) * 0.9, r * sy, Math.sin(i * 2.1) * 0.9);
      g.add(m);
    }
    return g;
  }

  /* ---------- 7. corrugated shipping container ---------- */
  function createContainer(colorIdx) {
    var c = CONTAINER_COLORS[(colorIdx || 0) % 4];
    var paint = cached(c, 0.55, 0.4), ribMat = cached(c * 0.72, 0.6, 0.45);
    var g = new THREE.Group();
    var body = box(2.6, 2.7, 6.5, paint); body.position.y = 1.35; g.add(body);
    for (var i = 0; i < 12; i++) {                     // side corrugation ribs
      for (var s = -1; s <= 1; s += 2) {
        var rib = box(0.06, 2.5, 0.16, ribMat);
        rib.position.set(s * 1.32, 1.35, -3.0 + i * 0.5); g.add(rib);
      }
    }
    for (var j = 0; j < 4; j++) {                      // top/bottom rails
      for (var s2 = -1; s2 <= 1; s2 += 2) {
        var rail = box(0.1, 0.12, 6.5, ribMat);
        rail.position.set(s2 * 1.28, j < 2 ? 0.06 : 2.64, 0); g.add(rail);
      }
    }
    for (var k = 0; k < 8; k++) {                      // corner castings
      var cc = box(0.24, 0.24, 0.24, MAT.metal);
      cc.position.set((k & 1 ? 1.22 : -1.22), (k & 2 ? 2.58 : 0.12), (k & 4 ? 3.26 : -3.26));
      g.add(cc);
    }
    for (var d = 0; d < 2; d++) {                      // double rear cargo doors
      var dx = d ? 0.63 : -0.63;
      var door = box(1.24, 2.5, 0.07, ribMat); door.position.set(dx, 1.35, 3.28); g.add(door);
      var rod = cyl(0.05, 2.4, MAT.chrome, 8); rod.position.set(dx, 1.35, 3.36); g.add(rod);
      var handle = box(0.16, 0.12, 0.06, MAT.metal); handle.position.set(dx, 1.3, 3.42); g.add(handle);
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
    createPlayerCar: createPlayerCar, createTruck: createTruck, createSedan: createSedan,
    createMotorcycle: createMotorcycle, createPalmTree: createPalmTree,
    createRock: createRock, createContainer: createContainer,
    createHammerPickup: createHammerPickup, createRamp: createRamp, materials: MAT
  };
})();
