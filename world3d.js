/* world3d.js — infinite procedural 3D road world (global THREE, window.Models3D) */
(function () {
  'use strict';

  const SEG_LEN = 4, ROAD_HALF_W = 6.0, VISIBLE = 90;
  const BACK = 3;                       // segments of ribbon drawn BEHIND the player car
  const SPAN = VISIBLE + BACK;          // ribbon spans j = -BACK .. VISIBLE
  const CURB_W = 0.34, SAND_D = 2.4, LANE_W = 0.12;
  const LANES = [-0.62, 0, 0.62];
  const FIRST_PROP_SEG = 5;             // scenery starts on the opening straightaway

  // light / dark variants so speed stripes alternate every 3 segments
  const C = {
    sand: new THREE.Color(0xc7a06b), sandD: new THREE.Color(0xb8925d),
    asphalt: new THREE.Color(0x39414a), asphaltD: new THREE.Color(0x262b31),
    curb: new THREE.Color(0xd9d9d9), curbD: new THREE.Color(0xb0b0b0),
    white: new THREE.Color(0xf3f5f8), whiteD: new THREE.Color(0x262b31)
  };

  // 7 strips: left sand, left curb, asphalt, right curb, right sand, 2 lane markings
  // [x0, x1, light color, dark color, y offset]
  const STRIPS = [
    [-ROAD_HALF_W * SAND_D, -ROAD_HALF_W, C.sand, C.sandD, 0.0],
    [-ROAD_HALF_W, -ROAD_HALF_W + CURB_W, C.curb, C.curbD, 0.06],
    [-ROAD_HALF_W, ROAD_HALF_W, C.asphalt, C.asphaltD, 0.0],
    [ROAD_HALF_W - CURB_W, ROAD_HALF_W, C.curb, C.curbD, 0.06],
    [ROAD_HALF_W, ROAD_HALF_W * SAND_D, C.sand, C.sandD, 0.0],
    [-0.31 * ROAD_HALF_W - LANE_W / 2, -0.31 * ROAD_HALF_W + LANE_W / 2, C.white, C.whiteD, 0.012],
    [0.31 * ROAD_HALF_W - LANE_W / 2, 0.31 * ROAD_HALF_W + LANE_W / 2, C.white, C.whiteD, 0.012]
  ];

  const rnd = (a, b) => a + Math.random() * (b - a);
  const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t); // cosine easeInOut
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function model(type) {
    const M = window.Models3D;
    if (!M) return new THREE.Group();
    if (type === 'palm') return M.createPalmTree();
    if (type === 'rock') return M.createRock(Math.floor(Math.random() * 3));
    if (type === 'container') return M.createContainer(Math.floor(Math.random() * 4));
    if (type === 'truck') return M.createTruck();
    if (type === 'sedan') return M.createSedan(Math.floor(Math.random() * 4));
    if (type === 'moto') return M.createMotorcycle(Math.floor(Math.random() * 3));
    return new THREE.Group();
  }

  function segAt(w, idx) {
    const a = w.segments, k = clamp(idx - a[0].idx, 0, a.length - 1);
    return a[k];
  }

  function addSeg(w, idx, curve, y, x) {
    const r = Math.random();
    const prop = r < 0.55 ? ['palm', rnd(1.25, 1.85)] : r < 0.82 ? ['rock', rnd(1.18, 1.80)] : ['container', rnd(1.65, 2.30)];
    const s = {
      idx, curve, y, x,
      propType: idx >= FIRST_PROP_SEG ? prop[0] : null,
      propOffset: prop[1], propSide: Math.random() < 0.5 ? -1 : 1
    };
    w.segments.push(s);
    return s;
  }

  function appendSection(w) {
    const last = w.segments[w.segments.length - 1];
    const n = 25 + Math.floor(Math.random() * 31); // 25..55 segments
    const c0 = last.curve, c1 = clamp(rnd(-0.012, 0.012), -0.012, 0.012);
    const y0 = last.y, y1 = clamp(y0 + rnd(-18, 24), -8, 16);
    let x = last.x, h = last.heading;
    for (let j = 1; j <= n; j++) {
      const t = ease(j / n), curve = c0 + (c1 - c0) * t, y = y0 + (y1 - y0) * t;
      h += curve * SEG_LEN; x += Math.sin(h) * SEG_LEN;
      const s = addSeg(w, last.idx + j, curve, y, x);
      s.heading = h;
    }
  }

  function ensureAhead(w, baseIdx) {
    while (w.segments[w.segments.length - 1].idx < baseIdx + Math.max(140, VISIBLE + 20)) appendSection(w);
    while (w.segments[0].idx < baseIdx - 30) w.segments.shift(); // prune behind
  }

  function buildMesh(scene) {
    const g = new THREE.BufferGeometry(), n = SPAN * STRIPS.length * 4;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), ind = new Uint32Array(SPAN * STRIPS.length * 6);
    // MeshLambertMaterial needs a normal per vertex — without one the flat road ribbon
    // shades black. The road is horizontal, so every vertex points straight up.
    const nrm = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) { nrm[v * 3] = 0; nrm[v * 3 + 1] = 1; nrm[v * 3 + 2] = 0; }
    for (let s = 0, ii = 0; s < STRIPS.length; s++) {
      for (let i = 0; i < SPAN; i++) {
        const b = (s * SPAN + i) * 4;
        ind[ii++] = b; ind[ii++] = b + 1; ind[ii++] = b + 2; ind[ii++] = b; ind[ii++] = b + 2; ind[ii++] = b + 3;
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(new THREE.BufferAttribute(ind, 1));
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.frustumCulled = false; scene.add(mesh); return mesh;
  }

  function pool(scene, type, n) {
    const arr = [];
    for (let i = 0; i < n; i++) { const m = model(type); m.visible = false; scene.add(m); arr.push(m); }
    return arr;
  }

  function pickSafeSpawn(w, minZ, maxZ, self) {
    for (let attempt = 0; attempt < 24; attempt++) {
      const z = rnd(minZ, maxZ);
      const lane = LANES[Math.floor(Math.random() * 3)];
      let sameLaneClose = false;
      const busyLanes = new Set();
      for (const o of w.traffic) {
        if (o === self) continue;
        const dz = Math.abs(o.z - z);
        if (o.offset === lane && dz < 58) { sameLaneClose = true; break; }
        if (dz < 40) busyLanes.add(o.offset);
      }
      // Never occupy all 3 lanes in the same longitudinal window
      if (!sameLaneClose && (busyLanes.size < 2 || busyLanes.has(lane))) {
        return { z, offset: lane };
      }
    }
    return { z: maxZ + rnd(20, 60), offset: LANES[Math.floor(Math.random() * 3)] };
  }

  function createWorld(scene) {
    const w = {
      scene, segments: [], mesh: buildMesh(scene),
      bx: new Float32Array(SPAN + 1), by: new Float32Array(SPAN + 1),
      bz: new Float32Array(SPAN + 1), bc: new Float32Array(SPAN + 1),
      pools: { palm: pool(scene, 'palm', 48), rock: pool(scene, 'rock', 24), container: pool(scene, 'container', 18) },
      traffic: [], pickups: [], ramps: [], heading: 0, animT: 0
    };
    const TRAFFIC_COUNT = 7;
    for (let i = 0; i < TRAFFIC_COUNT; i++) {
      const r = Math.random(), type = r < 0.3 ? 'truck' : r < 0.7 ? 'sedan' : 'moto';
      const hw = type === 'truck' ? 0.34 : type === 'sedan' ? 0.28 : 0.18;
      const sp = type === 'truck' ? rnd(20, 27) : type === 'sedan' ? rnd(28, 36) : rnd(36, 44);
      const mesh = model(type);
      scene.add(mesh);
      w.traffic.push({ z: 80 + i * 48, offset: LANES[i % 3], speed: sp, baseSpeed: sp, halfWidth: hw, type, mesh, prevRel: 0 });
    }
    const M = window.Models3D;
    for (let i = 0; i < 2; i++) {
      const mesh = M && M.createHammerPickup ? M.createHammerPickup() : new THREE.Group();
      scene.add(mesh);
      w.pickups.push({ z: 85 + i * 145, offset: LANES[(i + 1) % 3], collected: false, mesh, phase: i * Math.PI });
    }
    for (let i = 0; i < 2; i++) {
      const mesh = M && M.createRamp ? M.createRamp() : new THREE.Group();
      scene.add(mesh);
      w.ramps.push({ z: 110 + i * 155, offset: LANES[i % 3], mesh, phase: i * 1.7 });
    }
    resetWorld(w);
    return w;
  }

  function pickRampSpawn(w, minZ, maxZ, self) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const z = rnd(minZ, maxZ);
      const lane = LANES[Math.floor(Math.random() * 3)];
      let clash = false;
      for (const t of w.traffic) {
        if (!t.crashed && t.offset === lane && Math.abs(t.z - z) < 34) { clash = true; break; }
      }
      if (!clash) {
        for (const p of w.pickups) {
          if (!p.collected && Math.abs(p.z - z) < 36) { clash = true; break; }
        }
      }
      if (!clash) {
        for (const r of w.ramps) {
          if (r !== self && Math.abs(r.z - z) < 95) { clash = true; break; }
        }
      }
      if (!clash) return { z, offset: lane };
    }
    return { z: rnd(minZ, maxZ), offset: LANES[Math.floor(Math.random() * 3)] };
  }

  function pickPickupSpawn(w, minZ, maxZ, self) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const z = rnd(minZ, maxZ);
      const lane = LANES[Math.floor(Math.random() * 3)];
      let clash = false;
      for (const t of w.traffic) {
        if (!t.crashed && t.offset === lane && Math.abs(t.z - z) < 28) { clash = true; break; }
      }
      if (!clash) {
        for (const p of w.pickups) {
          if (p !== self && !p.collected && Math.abs(p.z - z) < 75) { clash = true; break; }
        }
      }
      if (!clash) return { z, offset: lane };
    }
    return { z: rnd(minZ, maxZ), offset: LANES[Math.floor(Math.random() * 3)] };
  }

  function resetWorld(w) {
    w.segments.length = 0; w.heading = 0; w.animT = 0;
    for (let i = 0; i < 20; i++) addSeg(w, i, 0, 0, 0).heading = 0; // 20 flat straight segments
    ensureAhead(w, 0);
    for (let i = 0; i < w.traffic.length; i++) {
      const t = w.traffic[i];
      const sp = pickSafeSpawn(w, 65 + i * 44, 105 + i * 44, t);
      t.z = sp.z; t.offset = sp.offset; t.speed = t.baseSpeed; t.prevRel = t.z;
      t.crashed = false;
      t.mesh.rotation.set(0, 0, 0);
    }
    for (let i = 0; i < w.pickups.length; i++) {
      const p = w.pickups[i];
      const sp = pickPickupSpawn(w, 55 + i * 135, 95 + i * 135, p);
      p.z = sp.z; p.offset = sp.offset; p.collected = false; p.mesh.visible = true;
    }
    for (let i = 0; i < w.ramps.length; i++) {
      const r = w.ramps[i];
      const sp = pickRampSpawn(w, 90 + i * 145, 130 + i * 145, r);
      r.z = sp.z; r.offset = sp.offset; r.mesh.visible = true;
    }
  }

  function pointAt(w, j, t, lateral, out) {
    const x = w.bx[j] + (w.bx[j + 1] - w.bx[j]) * t;
    const y = w.by[j] + (w.by[j + 1] - w.by[j]) * t;
    out.set(x + lateral * ROAD_HALF_W, y, w.bz[j] + (w.bz[j + 1] - w.bz[j]) * t);
    return x;
  }

  function updateWorld(w, dt, playerZ, playerX) {
    const baseIdx = Math.floor(playerZ / SEG_LEN);
    const frac = (playerZ - baseIdx * SEG_LEN) / SEG_LEN;
    ensureAhead(w, baseIdx);
    const base = segAt(w, baseIdx), next = segAt(w, baseIdx + 1);
    const playerY = base.y + (next.y - base.y) * frac;

    // Anchor heading h = 0 and elevation y = 0 at the exact player position (z = 0, j = frac),
    // then integrate forward & backward with midpoint steps so vertices never jump across segment boundaries.
    const h0 = -base.curve * frac * SEG_LEN;
    let x = -playerX * ROAD_HALF_W - Math.sin(0.5 * h0) * (frac * SEG_LEN);
    let h = h0;
    for (let j = 0; j <= VISIBLE; j++) {
      const s = segAt(w, baseIdx + j);
      const k = j + BACK;
      w.bx[k] = x;
      w.by[k] = s.y - playerY;
      w.bz[k] = -(j - frac) * SEG_LEN;
      w.bc[k] = s.curve;
      const dh = s.curve * SEG_LEN;
      x += Math.sin(h + 0.5 * dh) * SEG_LEN;
      h += dh;
    }
    let xb = w.bx[BACK], hb = h0;
    for (let j = -1; j >= -BACK; j--) {
      const s = segAt(w, baseIdx + j), k = j + BACK;
      const dh = s.curve * SEG_LEN;
      xb -= Math.sin(hb - 0.5 * dh) * SEG_LEN;
      hb -= dh;
      w.bx[k] = xb;
      w.by[k] = s.y - playerY;
      w.bz[k] = -(j - frac) * SEG_LEN;
      w.bc[k] = s.curve;
    }

    const pos = w.mesh.geometry.attributes.position.array, col = w.mesh.geometry.attributes.color.array;
    const put = (vi, px, py, pz, c) => {
      const o = vi * 3;
      pos[o] = px; pos[o + 1] = py; pos[o + 2] = pz; col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
    };
    for (let s = 0; s < STRIPS.length; s++) {
      const st = STRIPS[s];
      for (let i = -BACK; i < VISIBLE; i++) {
        const seg = segAt(w, baseIdx + i);
        const c = Math.floor(seg.idx / 3) % 2 === 0 ? st[2] : st[3];
        const a0 = i + BACK, a1 = a0 + 1, b = (s * SPAN + a0) * 4, yo = st[4];
        put(b,     w.bx[a0] + st[0], w.by[a0] + yo, w.bz[a0], c);
        put(b + 1, w.bx[a0] + st[1], w.by[a0] + yo, w.bz[a0], c);
        put(b + 2, w.bx[a1] + st[1], w.by[a1] + yo, w.bz[a1], c);
        put(b + 3, w.bx[a1] + st[0], w.by[a1] + yo, w.bz[a1], c);
      }
    }
    w.mesh.geometry.attributes.position.needsUpdate = true;
    w.mesh.geometry.attributes.color.needsUpdate = true;

    // pooled props: hide all, then place the ones on visible segments (including behind the car)
    for (const k in w.pools) for (const m of w.pools[k]) m.visible = false;
    const used = { palm: 0, rock: 0, container: 0 };
    for (let i = -BACK; i < VISIBLE; i++) {
      const seg = segAt(w, baseIdx + i);
      if (!seg.propType) continue;
      const p = w.pools[seg.propType];
      if (used[seg.propType] >= p.length) continue;
      const m = p[used[seg.propType]++], a0 = i + BACK, a1 = a0 + 1, dx = w.bx[a1] - w.bx[a0];
      m.visible = true;
      m.position.set(w.bx[a0] + seg.propSide * seg.propOffset * ROAD_HALF_W, w.by[a0], w.bz[a0]);
      m.rotation.y = -Math.atan2(dx, SEG_LEN);
    }

    // traffic with anti-wall lane-clearing logic
    const v = new THREE.Vector3();
    for (const t of w.traffic) {
      if (t.crashed) continue;
      let targetSpeed = t.baseSpeed;
      const otherLanes = new Set();
      for (const o of w.traffic) {
        if (o === t || o.crashed) continue;
        const dz = o.z - t.z;
        if (o.offset === t.offset && dz > 0 && dz < 32) {
          targetSpeed = Math.min(targetSpeed, o.speed * 0.92);
        } else if (o.offset !== t.offset && Math.abs(dz) < 28) {
          otherLanes.add(o.offset);
        }
      }
      // If both other lanes are occupied ahead/beside, only the trailing car yields to stagger cleanly
      if (otherLanes.size >= 2) {
        let isBehind = false;
        for (const o of w.traffic) {
          if (o !== t && o.offset !== t.offset && o.z >= t.z && o.z - t.z < 28) { isBehind = true; break; }
        }
        if (isBehind) targetSpeed = Math.min(targetSpeed, 16);
      }
      t.speed += (targetSpeed - t.speed) * Math.min(1, dt * 4);
      t.z += t.speed * dt;

      if (t.z < playerZ - 25) {
        const sp = pickSafeSpawn(w, playerZ + 210, playerZ + 360, t);
        t.z = sp.z; t.offset = sp.offset; t.speed = t.baseSpeed; t.prevRel = t.z;
      }
      // w.bx/by/bz[BACK + r] correspond to segment (baseIdx + r), so index by (t.z / SEG_LEN - baseIdx)
      const segRel = t.z / SEG_LEN - baseIdx;
      if (segRel < -BACK || segRel >= VISIBLE - 1) {
        t.mesh.visible = false;
        t.prevRel = t.z;
        continue;
      }
      const r = Math.floor(segRel), j = r + BACK, tt = segRel - r, dx = w.bx[j + 1] - w.bx[j];
      pointAt(w, j, tt, t.offset, v);
      t.mesh.visible = true;
      t.mesh.position.copy(v);
      t.mesh.rotation.y = -Math.atan2(dx, SEG_LEN);
      const spin = (t.z - t.prevRel) / 0.34; t.prevRel = t.z;
      const wheels = t.mesh.userData && t.mesh.userData.wheels;
      if (wheels) for (const wh of wheels) wh.rotation.x -= spin;
    }

    // glowing spinning hammer pickups
    w.animT += dt;
    for (const p of w.pickups) {
      if (p.collected || p.z < playerZ - 18) {
        const sp = pickPickupSpawn(w, playerZ + 125, playerZ + 250, p);
        p.z = sp.z; p.offset = sp.offset; p.collected = false;
      }
      const segRel = p.z / SEG_LEN - baseIdx;
      if (segRel < -BACK || segRel >= VISIBLE - 1) {
        p.mesh.visible = false;
        continue;
      }
      const r = Math.floor(segRel), j = r + BACK, tt = segRel - r;
      pointAt(w, j, tt, p.offset, v);
      p.mesh.visible = true;
      p.mesh.position.copy(v);
      const u = p.mesh.userData;
      if (u && u.spinGroup) {
        const pulse = 0.5 + 0.5 * Math.sin(w.animT * 5.2 + p.phase);
        u.spinGroup.rotation.y = w.animT * 3.0 + p.phase;
        u.spinGroup.position.y = 1.05 + Math.sin(w.animT * 3.6 + p.phase) * 0.22;
        u.ring.rotation.z = -w.animT * 2.4;
        u.ring.scale.setScalar(0.92 + pulse * 0.16);
        u.ringMat.opacity = 0.45 + pulse * 0.45;
        u.headMat.emissiveIntensity = 0.55 + pulse * 0.95;
        u.halo.scale.setScalar(0.88 + pulse * 0.28);
        u.haloMat.opacity = 0.55 + pulse * 0.40;
      }
    }

    // 3D launch ramps
    for (const rm of w.ramps) {
      if (rm.z < playerZ - 22) {
        const sp = pickRampSpawn(w, playerZ + 135, playerZ + 265, rm);
        rm.z = sp.z; rm.offset = sp.offset;
      }
      const segRel = rm.z / SEG_LEN - baseIdx;
      if (segRel < -BACK || segRel >= VISIBLE - 1) {
        rm.mesh.visible = false;
        continue;
      }
      const r = Math.floor(segRel), j = r + BACK, tt = segRel - r, dx = w.bx[j + 1] - w.bx[j];
      pointAt(w, j, tt, rm.offset, v);
      rm.mesh.visible = true;
      rm.mesh.position.copy(v);
      rm.mesh.rotation.y = -Math.atan2(dx, SEG_LEN);
      const u = rm.mesh.userData;
      if (u && u.lipMat) {
        const pulse = 0.5 + 0.5 * Math.sin(w.animT * 6.0 + rm.phase);
        u.lipMat.emissiveIntensity = 0.75 + pulse * 0.85;
        u.deckMat.emissiveIntensity = 0.45 + pulse * 0.35;
      }
    }
  }

  function respawnTraffic(w, t, playerZ) {
    const sp = pickSafeSpawn(w, playerZ + 210, playerZ + 360, t);
    t.z = sp.z; t.offset = sp.offset; t.speed = t.baseSpeed; t.prevRel = t.z;
    t.crashed = false;
    t.mesh.rotation.set(0, 0, 0);
  }

  function getRoadInfo(w, z) {
    const idx = Math.max(0, Math.floor(z / SEG_LEN));
    const frac = clamp((z - idx * SEG_LEN) / SEG_LEN, 0, 1);
    const s = segAt(w, idx), n = segAt(w, idx + 1), n2 = segAt(w, idx + 2);
    const slope0 = (n.y - s.y) / SEG_LEN;
    const slope1 = (n2.y - n.y) / SEG_LEN;
    return {
      curve: s.curve + (n.curve - s.curve) * frac,
      y: s.y + (n.y - s.y) * frac,
      slope: slope0 + (slope1 - slope0) * frac
    };
  }

  window.World3D = { createWorld, resetWorld, updateWorld, getRoadInfo, respawnTraffic, SEG_LEN, ROAD_HALF_W, VISIBLE, BACK };
})();
