/* Mahjong Setup's tile material, copied from mahjong-setup/js/material.js (keep the two the same: change it there, then copy it here).
   Used by the 3D tiles (js/tiles3d.js, ?3d). */
/* What the 3D tiles are made of. One material with settings, so looks can be tried out (preview/tiles.html);
   the table (js/table3d.js) uses the one picked there (PICK).
   Light goes into the tile: each point on the surface looks a little way in, through milky white to the green underneath,
   and near the edges out the other side. trans 0 is solid, as they were at first. */
export const LOOKS = {
  now:   { name: 'Original',       face: '#f4f6f1', deep: '#0a5a3c', back: '#2b9c6a', trans: 0,   texture: 0,   shine: .3,  carve: 0, warm: .5,   cloud: 0,  grain: 0, frost: 0,  pearl: 0 },
  resin: { name: 'Milky resin',    face: '#fdfdf8', deep: '#07603f', back: '#27a871', trans: .32, texture: .62, shine: .57, carve: .6, warm: .47, cloud: .5, grain: 0, frost: 0,  pearl: 0 },
  jade:  { name: 'Jade',           face: '#f0f6e9', deep: '#0d6040', back: '#4fb588', trans: .66, texture: .7, shine: .75, carve: .6, warm: .5,  cloud: 1,  grain: 0, frost: 0,  pearl: 0 },
  glass: { name: 'Frosted glass',  face: '#f7fbf8', deep: '#0c7a52', back: '#3cc48a', trans: .86, texture: .5,  shine: .35, carve: .35, warm: .5, cloud: .2, grain: 0, frost: 1,  pearl: 0 },
  bone:  { name: 'Bone & bamboo',  face: '#f7f0de', deep: '#9a6730', back: '#d0a060', trans: .16, texture: .8,  shine: .25, carve: .9, warm: .5,  cloud: .2, grain: 1, frost: 0,  pearl: 0 },
  pearl: { name: 'Mother of pearl', face: '#f8f5f1', deep: '#0a5a3c', back: '#2b9c6a', trans: .34, texture: .7,  shine: .85, carve: .5, warm: .5,  cloud: .5, grain: 0, frost: 0,  pearl: 1 },
};

export const PICK = LOOKS.resin;
// the tiles' shadow: lighter, the more light gets through them
export const shadowOf = (THREE, o) => ({ opacity: .2 - o.trans * .07, color: new THREE.Color('#3a3020').lerp(new THREE.Color(o.deep), o.trans * .5 * (1 - o.warm) * 1.2) });

export function tileMaterial(THREE, { TW, TT, TL, sun }) {
  const U = { uFace: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() }, uBack: { value: new THREE.Color() }, uSun: { value: sun.clone().normalize() },
    uTrans: { value: 0 }, uTex: { value: 0 }, uCloud: { value: 0 }, uGrain: { value: 0 }, uFrost: { value: 0 }, uPearl: { value: 0 }, uCarve: { value: 0 }, uWarm: { value: 0 } };
  const mat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', clearcoatRoughness: 0.2 });
  const f = (n) => n.toFixed(4);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    const vary = 'varying vec3 vP;\nvarying vec3 vN;\nvarying vec3 vLook;\nvarying vec3 vLit;\nvarying float vSeed;\nvarying float vUp;\nvarying float vTone;\n';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${vary}attribute float tone;\nattribute float seed;\nuniform vec3 uSun;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vP = position; vN = normal; vSeed = seed;   /* (each tile's own, so its pattern stays with it: js/tiles3d.js) */ vTone = tone;
        { mat3 R = mat3(normalize(instanceMatrix[0].xyz), normalize(instanceMatrix[1].xyz), normalize(instanceMatrix[2].xyz));
          vLook = (cameraPosition - (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz) * R; vLit = uSun * R;
          vUp = smoothstep(0.3, 0.8, (R * normal).y) * (1.0 - smoothstep(0.25, 0.8, normal.y)); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      ${vary}
      uniform vec3 uFace, uDeep, uBack; uniform float uTrans, uTex, uCloud, uGrain, uFrost, uPearl, uWarm;
      const vec3 BOX = vec3(${f(TW / 2)}, ${f(TT / 2)}, ${f(TL / 2)});
      float h31(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      float noise3(vec3 p) { vec3 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
        return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), u.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), u.x), u.y),
                   mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), u.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), u.x), u.y), u.z); }
      // how far from q to the outside of the tile, going along d
      float outside(vec3 q, vec3 d) { vec3 s = (sign(d) * BOX - q) / (d + sign(d) * 1e-5 + vec3(1e-6)); return max(0.0, min(s.x, min(s.y, s.z))); }
      float cloudAt(vec3 q) { vec3 p = q * vec3(6.0, 9.0, 4.2) + vSeed * 7.31; float a = noise3(p); return mix(a, noise3(p * 2.6 + a * 2.6), 0.36); }
      // the tile's own colour at a point inside it: white on top, a brighter band, a deep back
      vec3 stuff(vec3 q, float n, float blur, out float white) {
        float tt = (q.y + BOX.y) / (2.0 * BOX.y); white = smoothstep(0.50 - blur, 0.58 + blur, tt);
        float k = uCloud * uTex, vein = pow(1.0 - abs(2.0 * n - 1.0), 9.0);
        vec3 green = mix(uDeep, uBack, clamp(smoothstep(0.34 - blur, 0.44 + blur, tt) + (n - 0.5) * 1.9 * k, 0.0, 1.0));
        green = mix(green, vec3(0.80, 0.93, 0.84) * (uBack + 0.25), vein * 0.28 * k);
        vec3 face = uFace * mix(vec3(1.0), mix(vec3(0.80, 0.89, 0.81), vec3(1.0), smoothstep(0.25, 0.65, n)), k * 0.75);
        return mix(green, face, white);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 P = vP, N0 = normalize(vN), V0 = normalize(vLook), L0 = normalize(vLit); float white, coat = 0.0;
        float n0 = uCloud * uTex > 0.0 ? cloudAt(P) : 0.5;
        diffuseColor.rgb = stuff(P, n0, 0.0, white);
        float isFace = white;
        if (uTrans > 0.001) {
          // into the tile: nine looks along the way in, closer together near the surface, each as blurred as it is long (so no stripes), each lit by what light gets that far
          vec3 D = refract(-V0, N0, 0.67), got = vec3(0.0); float far = outside(P, D), was = 0.0, T = 1.0, n1 = uCloud * uTex > 0.0 ? cloudAt(P + D * min(far, 0.09)) : 0.5, thick = exp(mix(log(120.0), log(5.0), uTrans));
          for (int i = 0; i < 9; i++) {
            float to = pow(float(i + 1) / 9.0, 1.7) * far, ds = to - was; vec3 q = P + D * (was + ds * 0.5); was = to;
            float w, n = mix(n0, n1, min(1.0, to / 0.09));
            vec3 c = stuff(q, n, abs(D.y) * ds / (2.0 * BOX.y) * 0.9, w);
            float a = 1.0 - exp(-thick * mix(3.2, 0.85 + (n - 0.5) * uCloud * uTex, w) * ds), rim = min(BOX.x - abs(q.x), BOX.z - abs(q.z)), lit = 0.44 + 0.34 * exp(-outside(q, L0) * 4.0) + 0.46 * exp(-rim * 26.0);
            got += T * a * c * lit; T *= 1.0 - a; if (T < 0.03) break;
          }
          got += T * vec3(0.90, 0.885, 0.84) * mix(vec3(0.30, 0.42, 0.35), vec3(0.84), smoothstep(-0.85, 0.1, dot(D, L0)));   // (and out the other side: the table, dark right under the tile)
          diffuseColor.rgb = mix(diffuseColor.rgb, got, smoothstep(0.0, 0.2, uTrans));
        }
        // bone and bamboo: fine fibres along the tile, and small dark pores (gone when too small to see)
        float fib = 1.0 - smoothstep(0.35, 1.0, fwidth(P.x * 130.0) + fwidth(P.y * 130.0)), soft = 1.0 - smoothstep(0.35, 1.0, fwidth(P.x * 34.0) + fwidth(P.y * 34.0));
        if (uGrain > 0.0) {
          float k = uGrain * uTex, s = vSeed * 3.7, wob = noise3(vec3(P.x * 5.0, P.y * 5.0, P.z * 3.0) + s) * 0.05;
          float broad = noise3(vec3((P.x + wob) * 34.0, P.y * 34.0, P.z * 2.0) + s), fine = noise3(vec3((P.x + wob) * 130.0, P.y * 130.0, P.z * 5.0) + s), pore = smoothstep(0.78, 0.9, noise3(vec3(P.x * 120.0, P.y * 120.0, P.z * 18.0) + s)) * smoothstep(0.5, 0.9, abs(N0.y));
          diffuseColor.rgb *= 1.0 - k * ((broad - 0.35) * soft * mix(0.42, 0.20, isFace) + (fine - 0.4) * fib * mix(0.30, 0.24, isFace) + pore * fib * mix(0.22, 0.30, isFace));
          float node = smoothstep(0.010, 0.0, abs(P.z - (fract(vSeed * 0.618) - 0.5) * 0.3)); diffuseColor.rgb *= 1.0 - k * 0.16 * node * step(0.6, fract(vSeed * 0.377)) * (1.0 - isFace);
        }
        if (uFrost > 0.0) diffuseColor.rgb *= 1.0 + uFrost * uTex * 0.13 * (noise3(P * 150.0 + vSeed) - 0.5) * fib;
        if (uPearl > 0.0) {   // colours that shift as you turn it
          float n = noise3(P * vec3(5.0, 2.0, 3.2) + vSeed * 3.1), a = n * 0.9 + dot(V0, N0) * 1.1 + dot(V0.xz, vec2(0.9, 0.5));
          vec3 hue = 0.5 + 0.5 * cos(6.2832 * (a + vec3(0.0, 0.33, 0.67)));
          diffuseColor.rgb *= mix(vec3(1.0), 0.84 + 0.22 * hue, uPearl * uTex * isFace * 0.62);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.159, 0.584, 0.352), max(0.0, vTone) * 0.5 * (1.0 - isFace));   // (a tile picked out, or faded)
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.775, 0.791, 0.723), max(0.0, -vTone) * 0.72);
        // warmer (less green, then cream) or cooler (blue-white): mostly the white part, the back only a little
        { vec3 tint = uWarm > 0.0 ? mix(vec3(1.0), vec3(1.15, 0.945, 0.885), uWarm) : mix(vec3(1.0), vec3(0.93, 0.965, 1.07), -uWarm); diffuseColor.rgb *= mix(vec3(1.0), tint, mix(0.3, 1.0, isFace)); }
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.655, 0.638, 0.655), isFace * vUp * (1.0 - 0.45 * uTrans));   // (a standing tile's top edge, a shade darker than its face)`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + uTex * (uFrost * 0.35 * (noise3(vP * 90.0 + vSeed) - 0.3) + uGrain * 0.25 * (noise3(vec3(vP.x * 60.0, vP.y * 60.0, vP.z * 4.0)) - 0.5)), 0.05, 1.0);`)
      // light wraps round to the sides facing away, as it does through anything milky
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        { vec3 L = directionalLights[0].direction; float d = dot(normal, L), wrap = max(0.0, (d + 0.75) / 1.75) - max(0.0, d);
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * wrap * uTrans * 0.62 * RECIPROCAL_PI * mix(vec3(1.0), diffuseColor.rgb, 0.4); }
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float tt = (vP.y + BOX.y) / (2.0 * BOX.y); totalEmissiveRadiance += uBack * 1.3 * smoothstep(0.34, 0.44, tt) * (1.0 - isFace) * 0.16 * (1.0 - uGrain); }`);
  };
  return { mat, U, set(o) {
    U.uFace.value.set(o.face); U.uDeep.value.set(o.deep); U.uBack.value.set(o.back);
    U.uTrans.value = o.trans; U.uTex.value = o.texture; U.uCloud.value = o.cloud; U.uGrain.value = o.grain; U.uFrost.value = o.frost; U.uPearl.value = o.pearl; U.uCarve.value = o.carve; U.uWarm.value = o.warm * 2 - 1;
    mat.roughness = .68 - o.shine * .5; mat.specularIntensity = .18 + o.shine * .5; mat.clearcoat = Math.max(0, o.shine - .2) * .9; mat.clearcoatRoughness = .32 - o.shine * .22;
  } };
}

/* the art, multiplied onto the face; carve: cut in, with a shadow under the edge nearest the light */
export function artMaterial(THREE, { tex, COLS, ROWS, U, small = false }) {
  const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true, blending: THREE.MultiplyBlending, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCarve = U.uCarve; sh.uniforms.uSun = U.uSun;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cell;\nvarying vec2 vSun;\nuniform vec3 uSun;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (uv + cell) / vec2(${COLS}.0, ${ROWS}.0);
        { vec3 l = uSun * mat3(normalize(instanceMatrix[0].xyz), normalize(instanceMatrix[1].xyz), normalize(instanceMatrix[2].xyz)); vSun = normalize(vec2(l.x, -l.z) + 1e-5); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSun;\nuniform float uCarve;')
      .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nfloat inkAt(vec2 p) { vec3 c = texture2D(map, p).rgb; return 1.0 - min(c.r, min(c.g, c.b)); }')
      .replace('#include <map_fragment>', `
        vec3 art = texture2D(map, vMapUv, -0.8).rgb;
        vec2 off = vSun * vec2(0.026 / ${COLS}.0, 0.0195 / ${ROWS}.0);
        float here = inkAt(vMapUv), lip = here * (1.0 - inkAt(vMapUv + off)), far = here * (1.0 - inkAt(vMapUv - off * 0.7));
        diffuseColor.rgb *= mix(pow(art, vec3(1.35)) * (1.0 - uCarve * 0.8 * lip), vec3(1.0), uCarve * 0.34 * far);   // (the near edge in shadow, the far one catching the light)`);
  };
  return m;
}
