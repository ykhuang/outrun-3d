/* sky3d.js — 4-phase cyclical sky: lights, sun/moon, starfield, ocean + yacht, city skyline */
(function (global) {
  const T = global.THREE;
  if (!T) return;

  // Keyframes for dayPhase 0..3: Dusk, Night, Dawn, Day
  const KEY = [
    { label: 'Dusk',  night: 0.15, sky: 0xc85a38, fog: 0xdd7a44, hs: 0xffa86a, hg: 0x5c3a28, hi: 0.60, dc: 0xffc470, di: 0.70, sunY: 55,  moonY: 150, star: 0.12, ocean: 0x1f5f74, win: 0.35 },
    { label: 'Night', night: 1.00, sky: 0x0b1224, fog: 0x111a2a, hs: 0x2c3d60, hg: 0x10151f, hi: 0.34, dc: 0x8fb4e8, di: 0.34, sunY: -140, moonY: 175, star: 1.00, ocean: 0x0a1a2a, win: 1.00 },
    { label: 'Dawn',  night: 0.45, sky: 0x4a5570, fog: 0x44506a, hs: 0x8895b5, hg: 0x3a4050, hi: 0.56, dc: 0xffd0a0, di: 0.62, sunY: 45,  moonY: 120, star: 0.06, ocean: 0x24405a, win: 0.22 },
    { label: 'Day',   night: 0.00, sky: 0x8fb8e8, fog: 0x9cb9d8, hs: 0xc2d8f2, hg: 0x4a5a6a, hi: 0.88, dc: 0xfff4e0, di: 1.00, sunY: 125, moonY: 60,  star: 0.00, ocean: 0x2f6a8f, win: 0.05 }
  ];

  const TMP = new T.Color(), TMP2 = new T.Color();
  const lerp = (a, b, f) => a + (b - a) * f;
  const mix = (out, a, b, f) => out.setHex(a).lerp(TMP2.setHex(b), f);
  const clamp = (v) => Math.max(0, Math.min(1, v));

  function createSky(scene) {
    const sky = { group: new T.Group(), phase: 3, nightAmount: 0 };
    sky.group.name = 'Sky3D';
    scene.add(sky.group);

    // 1. backdrop, fog and lights
    sky.bg = new T.Color(KEY[3].sky);
    scene.background = sky.bg;
    sky.fog = new T.FogExp2(new T.Color(KEY[3].fog), 0.0028);
    scene.fog = sky.fog;
    sky.hemi = new T.HemisphereLight(0xc2d8f2, 0x4a5a6a, 0.88);
    sky.dir = new T.DirectionalLight(0xfff4e0, 1.0);
    sky.dir.position.set(0, 125, -360);
    scene.add(sky.hemi, sky.dir);

    // 2. sun, moon + glow halo, starfield (far ahead at z = -360)
    sky.sun = new T.Mesh(new T.SphereGeometry(16, 24, 24),
      new T.MeshBasicMaterial({ color: 0xffd98a, transparent: true, fog: false }));
    sky.moon = new T.Mesh(new T.SphereGeometry(11, 24, 24),
      new T.MeshBasicMaterial({ color: 0xd9e4f2, transparent: true, fog: false }));
    sky.halo = new T.Mesh(new T.SphereGeometry(24, 24, 24),
      new T.MeshBasicMaterial({ color: 0x9fb8d8, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    sky.sun.position.set(-50, 125, -360);
    sky.moon.position.set(60, 60, -360);
    sky.halo.position.copy(sky.moon.position);
    sky.group.add(sky.sun, sky.moon, sky.halo);

    const N = 220, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = 180 + Math.random() * 170;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 30 + Math.random() * 230;
      pos[i * 3 + 2] = -360 - Math.random() * 140;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    sky.stars = new T.Points(g, new T.PointsMaterial({
      color: 0xffffff, size: 2.2, transparent: true, opacity: 0, sizeAttenuation: true, fog: false
    }));
    sky.group.add(sky.stars);

    // 3. left-side ocean plane + small white yacht silhouette
    sky.oceanMat = new T.MeshLambertMaterial({ color: 0x2f6a8f });
    sky.ocean = new T.Mesh(new T.PlaneGeometry(300, 700), sky.oceanMat);
    sky.ocean.rotation.x = -Math.PI / 2;
    sky.ocean.position.set(-180, -1.8, -220);
    sky.group.add(sky.ocean);

    const wm = new T.MeshLambertMaterial({ color: 0xf4f7fb });
    const box = (w, h, d, x, y, z) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), wm); m.position.set(x, y, z); return m; };
    sky.yacht = new T.Group();
    const sail = new T.Mesh(new T.ConeGeometry(1.5, 3.2, 3), wm);
    sail.position.set(1.6, 2.6, 0); sail.rotation.z = -0.12;
    sky.yacht.add(box(6, 1.2, 2, 0, 0.6, 0), box(2.2, 1.2, 1.6, -1.4, 1.8, 0), box(0.2, 3.4, 0.2, 0.8, 2.9, 0), sail);
    sky.yacht.position.set(-150, -1.2, -140);
    sky.group.add(sky.yacht);

    // 4. right-side city skyline with emissive warm-yellow window strips
    sky.city = new T.Group();
    sky.cityMat = new T.MeshLambertMaterial({ color: 0x2b3340, emissive: 0x0a0d14 });
    sky.winMat = new T.MeshLambertMaterial({ color: 0x14161c, emissive: 0xffc46b, emissiveIntensity: 0.05 });
    for (let i = 0; i < 16; i++) {
      const w = 10 + Math.random() * 14, h = 18 + Math.random() * 62, d = 10 + Math.random() * 14;
      const x = 25 + (i / 15) * 195 + (Math.random() - 0.5) * 8;
      const b = new T.Mesh(new T.BoxGeometry(w, h, d), sky.cityMat);
      b.position.set(x, h / 2 - 1.8, -320);
      sky.city.add(b);
      for (let s = 0; s < 2; s++) {
        const strip = new T.Mesh(new T.BoxGeometry(w * 0.88, 1.1, 0.6), sky.winMat);
        strip.position.set(x, h * (0.42 + s * 0.26), -320 + d / 2 + 0.35);
        sky.city.add(strip);
      }
    }
    sky.group.add(sky.city);
    return sky;
  }

  function updateSky(sky, dayPhase, bgOffset, timeSec) {
    const p = ((dayPhase % 4) + 4) % 4;
    const i = Math.floor(p), f = p - i;
    const a = KEY[i], b = KEY[(i + 1) % 4];
    const night = clamp(lerp(a.night, b.night, f));
    sky.phase = p;
    sky.nightAmount = night;

    // smooth backdrop / fog / lights
    mix(sky.bg, a.sky, b.sky, f);
    mix(sky.fog.color, a.fog, b.fog, f);
    mix(sky.hemi.color, a.hs, b.hs, f);
    mix(sky.hemi.groundColor, a.hg, b.hg, f);
    sky.hemi.intensity = lerp(a.hi, b.hi, f);
    mix(sky.dir.color, a.dc, b.dc, f);
    sky.dir.intensity = lerp(a.di, b.di, f);

    // sun fades out, moon + halo fade in past nightAmount 0.2
    const bob = Math.sin(timeSec * 0.12) * 6;
    sky.sun.position.y = lerp(a.sunY, b.sunY, f) + bob;
    sky.moon.position.y = lerp(a.moonY, b.moonY, f) + bob * 0.5;
    sky.halo.position.copy(sky.moon.position);
    sky.sun.material.opacity = clamp(1 - night * 1.25);
    sky.sun.visible = sky.sun.material.opacity > 0.02;
    const m = clamp((night - 0.2) / 0.8);
    sky.moon.material.opacity = m;
    sky.moon.visible = sky.halo.visible = m > 0.02;
    sky.halo.material.opacity = m * 0.28;

    // starfield (twinkle) fades in with the night
    sky.stars.material.opacity = lerp(a.star, b.star, f) * (0.85 + 0.15 * Math.sin(timeSec * 2.1));
    sky.stars.visible = sky.stars.material.opacity > 0.02;

    // ocean shimmer + yacht bob
    mix(sky.oceanMat.color, a.ocean, b.ocean, f);
    sky.oceanMat.color.multiplyScalar(1 + 0.05 * Math.sin(timeSec * 0.7));
    sky.yacht.position.y = -1.2 + Math.sin(timeSec * 0.9) * 0.18;
    sky.yacht.rotation.z = Math.sin(timeSec * 0.6) * 0.03;

    // city windows glow brightly at night
    sky.winMat.emissiveIntensity = lerp(a.win, b.win, f);

    // directional light follows the dominant body; slight horizontal backdrop shift
    const w = night;
    sky.dir.position.set(
      lerp(sky.sun.position.x, sky.moon.position.x, w),
      Math.max(20, lerp(sky.sun.position.y, sky.moon.position.y, w)),
      -360
    );
    sky.group.position.x = (bgOffset || 0) * 24;
    sky.group.position.y = Math.sin(timeSec * 0.05) * 2;

    return { label: f < 0.5 ? a.label : b.label, nightAmount: night };
  }

  global.Sky3D = { createSky, updateSky };
})(typeof window !== 'undefined' ? window : globalThis);
