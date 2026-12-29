/* sky3d.js — 4-phase cyclical sky: lights, sun/moon, starfield, city skyline.
   Ocean / sand / dunes are no longer static planes here: world3d.js draws them as
   road-following ribbon strips so they can never cut across the curving/hilly road. */
(function (global) {
  const T = global.THREE;
  if (!T) return;

  // Keyframes: 0=Dusk, 1=Night, 2=Dawn, 3=Day
  const KEY = [
    { label: 'Dusk',  night: 0.25, sky: 0xc85a38, fog: 0xdd7a44, hs: 0xffa86a, hg: 0x5c3a28, hi: 0.60, dc: 0xffc470, di: 0.70, sunY: 55,  moonY: 150, star: 0.12, ocean: 0x1f5f74, win: 0.35 },
    { label: 'Night', night: 1.00, sky: 0x0b1224, fog: 0x111a2a, hs: 0x2c3d60, hg: 0x10151f, hi: 0.34, dc: 0x8fb4e8, di: 0.34, sunY: -140, moonY: 175, star: 1.00, ocean: 0x0a1a2a, win: 1.00 },
    { label: 'Dawn',  night: 0.35, sky: 0x4a5570, fog: 0x44506a, hs: 0x8895b5, hg: 0x3a4050, hi: 0.56, dc: 0xffd0a0, di: 0.62, sunY: 45,  moonY: 120, star: 0.06, ocean: 0x24405a, win: 0.22 },
    { label: 'Day',   night: 0.00, sky: 0x8fb8e8, fog: 0x9cb9d8, hs: 0xc2d8f2, hg: 0x4a5a6a, hi: 0.88, dc: 0xfff4e0, di: 1.00, sunY: 125, moonY: 60,  star: 0.00, ocean: 0x2f6a8f, win: 0.05 }
  ];

  // Exact cycle proportions summing to 1.0:
  // Day 1/2 (4/8), Dusk 1/8, Night 1/8, Dawn 2/8
  const SEGMENTS = [
    { key: 3, start: 0.000, dur: 0.500 }, // Day   4/8 (50.0%)
    { key: 0, start: 0.500, dur: 0.125 }, // Dusk  1/8 (12.5%)
    { key: 1, start: 0.625, dur: 0.125 }, // Night 1/8 (12.5%)
    { key: 2, start: 0.750, dur: 0.250 }  // Dawn  2/8 (25.0%)
  ];

  const TMP = new T.Color(), TMP2 = new T.Color();
  const lerp = (a, b, f) => a + (b - a) * f;
  const mix = (out, a, b, f) => out.setHex(a).lerp(TMP2.setHex(b), f);
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const smoothstep = (t) => t * t * (3 - 2 * t);

  // City skyline footing: deep foundation so the buildings stay planted on the horizon
  // while the road ribbon rises and falls over hills.
  const CITY_BASE_Y = -26, CITY_Z = -340;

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

    // 5. right-side city skyline with emissive warm-yellow window strips,
    //    rooted on the horizon via deep foundations (no static ground plane underneath)
    const baseY = CITY_BASE_Y;
    sky.city = new T.Group();
    sky.cityMat = new T.MeshLambertMaterial({ color: 0x2b3340, emissive: 0x0a0d14 });
    sky.winMat = new T.MeshLambertMaterial({ color: 0x14161c, emissive: 0xffc46b, emissiveIntensity: 0.05 });
    for (let i = 0; i < 16; i++) {
      const w = 10 + Math.random() * 14, h = 46 + Math.random() * 64, d = 10 + Math.random() * 14;
      const x = 25 + (i / 15) * 195 + (Math.random() - 0.5) * 8;
      const b = new T.Mesh(new T.BoxGeometry(w, h, d), sky.cityMat);
      b.position.set(x, baseY + h / 2, CITY_Z);
      sky.city.add(b);
      for (let s = 0; s < 2; s++) {
        const strip = new T.Mesh(new T.BoxGeometry(w * 0.88, 1.1, 0.6), sky.winMat);
        strip.position.set(x, baseY + h * (0.58 + s * 0.18), CITY_Z + d / 2 + 0.35);
        sky.city.add(strip);
      }
    }
    sky.group.add(sky.city);
    return sky;
  }

  function updateSky(sky, cycle01, bgOffset, timeSec) {
    const u = ((cycle01 % 1) + 1) % 1;
    let si = 0;
    for (let k = 0; k < SEGMENTS.length; k++) {
      if (u >= SEGMENTS[k].start && u < SEGMENTS[k].start + SEGMENTS[k].dur) { si = k; break; }
    }
    const seg = SEGMENTS[si];
    const nextSeg = SEGMENTS[(si + 1) % SEGMENTS.length];
    const localT = (u - seg.start) / seg.dur;
    // Hold core look across first 65% of segment, then smoothly blend into next segment over final 35%
    const f = localT > 0.65 ? smoothstep((localT - 0.65) / 0.35) : 0;
    const a = KEY[seg.key], b = KEY[nextSeg.key];
    const night = clamp(lerp(a.night, b.night, f));
    sky.phase = u;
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

    return { label: a.label, nightAmount: night };
  }

  global.Sky3D = { createSky, updateSky };
})(typeof window !== 'undefined' ? window : globalThis);
