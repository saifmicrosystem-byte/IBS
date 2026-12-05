import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { StageTierTheme } from './StageEmblem';

interface Hero3DStageProps {
  activeTier: StageTierTheme;
}

const TIER_ACCENT_HEX: Record<StageTierTheme, number> = {
  t0: 0x38bdf8,
  t10: 0x34d399,
  t20: 0xe879f9,
  t50: 0xf43f5e,
};

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function Hero3DStage({ activeTier }: Hero3DStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const tierColorRef = useRef<number>(TIER_ACCENT_HEX[activeTier]);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    tierColorRef.current = TIER_ACCENT_HEX[activeTier];
  }, [activeTier]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || typeof window === 'undefined') return;

    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      const isSoftwareGl = detectSoftwareWebGL();
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(container.clientWidth, 260);
    const height = Math.max(container.clientHeight, 260);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'pan-y';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050a3a, 0.048);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 1.35, 6.4);
    camera.lookAt(0, 0.25, 0);

    // Mandatory Studio Reflection Environment for realistic gold & crystal PBR
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Three-point Studio Lighting Rig
    const ambient = new THREE.HemisphereLight(0x9fb4ff, 0x050828, 0.85);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffe7a3, 2.3);
    keyLight.position.set(4.5, 6.2, 5.5);
    keyLight.castShadow = renderer.shadowMap.enabled;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x6c8cff, 1.15);
    fillLight.position.set(-5.0, 2.2, 3.0);
    scene.add(fillLight);

    const rimLight = new THREE.PointLight(tierColorRef.current, 5.5, 16, 1.6);
    rimLight.position.set(0, 1.8, -3.5);
    scene.add(rimLight);

    // Disposable tracking lists
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };

    // PBR Materials
    const brushedGoldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf6c343,
        metalness: 0.92,
        roughness: 0.18,
      })
    );
    const antiqueGoldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc8870b,
        metalness: 0.88,
        roughness: 0.34,
      })
    );
    const obsidianNavyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x09104e,
        metalness: 0.35,
        roughness: 0.42,
      })
    );
    const tierAccentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: tierColorRef.current,
        emissive: tierColorRef.current,
        emissiveIntensity: 0.85,
        metalness: 0.55,
        roughness: 0.22,
      })
    );
    const crystalCoreMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xe6f3ff,
        emissive: tierColorRef.current,
        emissiveIntensity: 0.28,
        metalness: 0.1,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      })
    );

    // Root Hero Trophy Group
    const heroGroup = new THREE.Group();
    heroGroup.position.set(0, -0.15, 0);
    scene.add(heroGroup);

    // 1. Layered Architectural Stage Pedestal (Octagonal + Stepped Rings)
    const baseOuter = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.95, 2.2, 0.28, 8)),
      obsidianNavyMat
    );
    baseOuter.position.y = -1.48;
    baseOuter.receiveShadow = true;
    heroGroup.add(baseOuter);

    const baseGoldTrim = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.75, 1.88, 0.12, 32)),
      antiqueGoldMat
    );
    baseGoldTrim.position.y = -1.29;
    heroGroup.add(baseGoldTrim);

    const baseGlowRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.78, 0.032, 16, 64)),
      tierAccentMat
    );
    baseGlowRing.rotation.x = Math.PI / 2;
    baseGlowRing.position.y = -1.23;
    heroGroup.add(baseGlowRing);

    const plinth = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.95, 1.32, 0.42, 8)),
      obsidianNavyMat
    );
    plinth.position.y = -1.03;
    heroGroup.add(plinth);

    // 2. Sculpted Lathe Trophy Chalice (Multi-part Silhouette)
    const cupProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.62, 0.0),
      new THREE.Vector2(0.55, 0.16),
      new THREE.Vector2(0.24, 0.34),
      new THREE.Vector2(0.18, 0.72),
      new THREE.Vector2(0.32, 0.94),
      new THREE.Vector2(0.76, 1.24),
      new THREE.Vector2(0.92, 1.82),
      new THREE.Vector2(0.84, 1.98),
      new THREE.Vector2(0.74, 1.98),
      new THREE.Vector2(0.66, 1.48),
      new THREE.Vector2(0.0, 1.24),
    ];
    const chaliceMesh = new THREE.Mesh(
      trackGeo(new THREE.LatheGeometry(cupProfile, 48)),
      brushedGoldMat
    );
    chaliceMesh.position.y = -0.82;
    chaliceMesh.castShadow = true;
    heroGroup.add(chaliceMesh);

    // 3. Swept Left & Right Trophy Handles via TubeGeometry
    const createHandleCurve = (dir: number) =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(dir * 0.78, 0.96, 0),
        new THREE.Vector3(dir * 1.28, 1.05, 0),
        new THREE.Vector3(dir * 1.34, 0.56, 0),
        new THREE.Vector3(dir * 0.85, 0.25, 0),
        new THREE.Vector3(dir * 0.52, 0.14, 0),
      ]);
    const leftHandle = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(createHandleCurve(-1), 28, 0.072, 12, false)),
      brushedGoldMat
    );
    const rightHandle = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(createHandleCurve(1), 28, 0.072, 12, false)),
      brushedGoldMat
    );
    heroGroup.add(leftHandle, rightHandle);

    // 4. Floating Faceted Merit Crystal Core hovering above chalice
    const crystalGroup = new THREE.Group();
    crystalGroup.position.set(0, 1.45, 0);
    heroGroup.add(crystalGroup);

    const crystalMesh = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.46, 0)),
      crystalCoreMat
    );
    crystalMesh.scale.set(0.95, 1.35, 0.95);
    crystalGroup.add(crystalMesh);

    const crystalWire = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.5, 0)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffe48a,
          wireframe: true,
          transparent: true,
          opacity: 0.45,
        })
      )
    );
    crystalWire.scale.set(0.95, 1.35, 0.95);
    crystalGroup.add(crystalWire);

    // 5. Dual Tilted Gyroscope Orbit Rings + 4 Orbiting Merit Nodes
    const orbitGroupA = new THREE.Group();
    orbitGroupA.position.set(0, 0.65, 0);
    orbitGroupA.rotation.set(0.42, 0.18, 0.25);
    heroGroup.add(orbitGroupA);

    const ringA = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.88, 0.036, 16, 80)),
      brushedGoldMat
    );
    orbitGroupA.add(ringA);

    const orbitGroupB = new THREE.Group();
    orbitGroupB.position.set(0, 0.65, 0);
    orbitGroupB.rotation.set(-0.52, -0.3, -0.35);
    heroGroup.add(orbitGroupB);

    const ringB = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(2.15, 0.025, 14, 80)),
      tierAccentMat
    );
    orbitGroupB.add(ringB);

    const nodeGeo = trackGeo(new THREE.OctahedronGeometry(0.1, 0));
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2;
      const node = new THREE.Mesh(nodeGeo, i % 2 === 0 ? brushedGoldMat : tierAccentMat);
      node.position.set(Math.cos(angle) * 2.15, Math.sin(angle) * 2.15, 0);
      orbitGroupB.add(node);
    }

    // 6. Subtle Floating Starlight Particles
    const particleCount = 110;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 9.5;
      positions[i * 3 + 1] = (Math.random() - 0.45) * 6.0;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 6.0 - 0.5;
    }
    const particleGeo = trackGeo(new THREE.BufferGeometry());
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particleMat = trackMat(
      new THREE.PointsMaterial({
        color: 0xffdf7a,
        size: 0.045,
        transparent: true,
        opacity: 0.72,
      })
    );
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    // Interactive Drag & Hover Tilt State
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let targetRotY = -0.25;
    let targetRotX = 0.06;
    let currentRotY = -0.25;
    let currentRotX = 0.06;
    const currentAccent = new THREE.Color(tierColorRef.current);
    const desiredAccent = new THREE.Color(tierColorRef.current);

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (isDragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        prevX = e.clientX;
        prevY = e.clientY;
        targetRotY += dx * 0.011;
        targetRotX = Math.max(-0.45, Math.min(0.45, targetRotX + dy * 0.007));
      } else if (rect.width > 0 && rect.height > 0) {
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        targetRotX = Math.max(-0.25, Math.min(0.32, ny * 0.35 + 0.06));
        if (!prefersReducedMotion) {
          targetRotY += nx * 0.008;
        }
      }
    };
    const onPointerUp = () => {
      isDragging = false;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglFailed(true);
    };
    const onContextRestored = () => {
      setWebglFailed(false);
    };
    domEl.addEventListener('webglcontextlost', onContextLost);
    domEl.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 200);
        const h = Math.max(entry.contentRect.height, 200);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    // Animation Loop
    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      if (!isDragging && !prefersReducedMotion) {
        targetRotY += dt * 0.35;
      }

      currentRotY += (targetRotY - currentRotY) * 0.08;
      currentRotX += (targetRotX - currentRotX) * 0.08;

      heroGroup.rotation.y = currentRotY;
      heroGroup.rotation.x = currentRotX;

      if (!prefersReducedMotion) {
        crystalGroup.position.y = 1.45 + Math.sin(elapsed * 2.1) * 0.09;
        crystalGroup.rotation.y = elapsed * 0.9;
        orbitGroupA.rotation.z += dt * 0.45;
        orbitGroupB.rotation.z -= dt * 0.55;
        particles.rotation.y = elapsed * 0.04;
      }

      desiredAccent.setHex(tierColorRef.current);
      currentAccent.lerp(desiredAccent, 0.08);
      rimLight.color.copy(currentAccent);
      tierAccentMat.color.copy(currentAccent);
      tierAccentMat.emissive.copy(currentAccent);
      crystalCoreMat.emissive.copy(currentAccent);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('webglcontextlost', onContextLost);
      domEl.removeEventListener('webglcontextrestored', onContextRestored);

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
    };
  }, []);

  if (webglFailed) {
    return (
      <div className="w-full h-full flex items-center justify-center p-6">
        <div className="w-40 h-40 rounded-full stage-crest flex flex-col items-center justify-center text-center shadow-[0_0_40px_rgba(245,197,66,0.45)]">
          <b className="stage-heading font-display text-4xl font-black tracking-wider">IBS</b>
          <span className="mt-1 text-[11px] font-bold text-[#ffd45a]">Scholarship Cup</span>
        </div>
      </div>
    );
  }

  return <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />;
}
