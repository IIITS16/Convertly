"use client";

import { PerspectiveCamera } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import type { MutableRefObject } from "react";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  type CubeFileKind,
  createFormatGlyphTexture,
  createRadialHaloTexture,
  mulberry32,
} from "./scene-helpers";

interface CubeNodeSpec {
  id: number;
  kind: CubeFileKind;
  gridX: number;
  gridY: number;
  gridZ: number;
  basePos: [number, number, number];
  heightScale: number;
  floatPhase: number;
  floatSpeed: number;
  edgeHex: string;
}

const EDGE_PALETTE = ["#38bdf8", "#3b82f6", "#8b5cf6"] as const;

function buildMatrixSpecs(): CubeNodeSpec[] {
  const rand = mulberry32(20261212);
  const specs: CubeNodeSpec[] = [];
  let idx = 0;

  // Deterministic placement of recognizable featured file cubes in the outer front & top faces
  const specialByCoord = new Map<string, CubeFileKind>([
    ["2,2,2", "pdf"],
    ["0,2,2", "jpg"],
    ["2,0,2", "png"],
    ["1,1,2", "webp"],
    ["0,1,1", "pdf"],
    ["2,1,1", "jpg"],
    ["1,2,1", "png"],
    ["1,0,2", "webp"],
    ["0,0,2", "pdf"],
  ]);

  for (let gx = 0; gx < 3; gx += 1) {
    for (let gy = 0; gy < 3; gy += 1) {
      for (let gz = 0; gz < 3; gz += 1) {
        const key = `${gx},${gy},${gz}`;
        const kind = specialByCoord.get(key) ?? "core";
        const cx = (gx - 1) * 1.48;
        const cy = (gy - 1) * 1.42 + (rand() - 0.5) * 0.24;
        const cz = (gz - 1) * 1.48;
        const heightScale = kind === "core" ? 0.72 + rand() * 0.45 : 0.96;
        const edgeHex =
          kind === "pdf"
            ? "#8b5cf6"
            : kind === "png"
              ? "#22d3ee"
              : kind === "jpg"
                ? "#38bdf8"
                : kind === "webp"
                  ? "#60a5fa"
                  : EDGE_PALETTE[idx % EDGE_PALETTE.length];

        specs.push({
          id: idx,
          kind,
          gridX: gx,
          gridY: gy,
          gridZ: gz,
          basePos: [cx, cy, cz],
          heightScale,
          floatPhase: rand() * Math.PI * 2,
          floatSpeed: 0.65 + rand() * 0.65,
          edgeHex,
        });
        idx += 1;
      }
    }
  }
  return specs;
}

function InnerFileArt({
  kind,
  textures,
}: {
  kind: CubeFileKind;
  textures: Record<"PDF" | "JPG" | "PNG" | "WEBP", THREE.CanvasTexture>;
}) {
  if (kind === "pdf") {
    return (
      <group>
        {/* Layered 3D document sheets */}
        <mesh position={[-0.05, 0.02, -0.08]}>
          <boxGeometry args={[0.42, 0.56, 0.025]} />
          <meshStandardMaterial color="#1e1b4b" emissive="#6d28d9" emissiveIntensity={0.45} />
        </mesh>
        <mesh position={[0.04, 0.04, 0.02]}>
          <boxGeometry args={[0.42, 0.56, 0.025]} />
          <meshStandardMaterial
            color="#312e81"
            emissive="#8b5cf6"
            emissiveIntensity={0.85}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[0.04, 0.16, 0.045]}>
          <boxGeometry args={[0.26, 0.05, 0.015]} />
          <meshBasicMaterial color="#c084fc" />
        </mesh>
        <mesh position={[0.02, 0.02, 0.22]}>
          <planeGeometry args={[0.58, 0.58]} />
          <meshBasicMaterial map={textures.PDF} transparent opacity={1} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  if (kind === "jpg") {
    return (
      <group>
        <mesh position={[0, 0, -0.05]}>
          <boxGeometry args={[0.56, 0.44, 0.04]} />
          <meshStandardMaterial color="#0f172a" roughness={0.25} metalness={0.75} />
        </mesh>
        {/* 3D sculpted mountain silhouette & glowing sun inside frame */}
        <mesh position={[-0.06, -0.04, 0.05]}>
          <coneGeometry args={[0.17, 0.25, 4]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={1} />
        </mesh>
        <mesh position={[0.13, 0.1, 0.06]}>
          <sphereGeometry args={[0.07, 14, 14]} />
          <meshBasicMaterial color="#7dd3fc" />
        </mesh>
        <mesh position={[0, 0, 0.22]}>
          <planeGeometry args={[0.58, 0.58]} />
          <meshBasicMaterial map={textures.JPG} transparent opacity={1} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  if (kind === "png") {
    return (
      <group>
        {/* Staggered translucent checkerboard tiles representing alpha transparency */}
        {[
          [-0.1, 0.1, -0.04, "#22d3ee"],
          [0.1, 0.1, 0.02, "#1e293b"],
          [-0.1, -0.1, 0.04, "#1e293b"],
          [0.1, -0.1, -0.02, "#38bdf8"],
        ].map(([x, y, z, col], i) => (
          <mesh key={i} position={[x as number, y as number, z as number]}>
            <boxGeometry args={[0.17, 0.17, 0.03]} />
            <meshStandardMaterial
              color={col as string}
              emissive={col as string}
              emissiveIntensity={col === "#1e293b" ? 0.14 : 0.9}
              transparent
              opacity={0.92}
            />
          </mesh>
        ))}
        <mesh position={[0, 0, 0.22]}>
          <planeGeometry args={[0.58, 0.58]} />
          <meshBasicMaterial map={textures.PNG} transparent opacity={1} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  if (kind === "webp") {
    return (
      <group>
        <mesh rotation={[0.45, 0.35, 0]}>
          <torusGeometry args={[0.21, 0.028, 10, 28]} />
          <meshStandardMaterial color="#38bdf8" emissive="#2563eb" emissiveIntensity={1.1} />
        </mesh>
        <mesh rotation={[-0.45, -0.35, 0]}>
          <torusGeometry args={[0.14, 0.022, 10, 24]} />
          <meshStandardMaterial color="#c084fc" emissive="#8b5cf6" emissiveIntensity={1.1} />
        </mesh>
        <mesh position={[0, 0, 0.22]}>
          <planeGeometry args={[0.58, 0.58]} />
          <meshBasicMaterial map={textures.WEBP} transparent opacity={1} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  // Core node subtle glowing core filament
  return (
    <mesh>
      <octahedronGeometry args={[0.24, 0]} />
      <meshStandardMaterial color="#38bdf8" emissive="#2563eb" emissiveIntensity={0.8} wireframe />
    </mesh>
  );
}

export interface FileMatrixSceneProps {
  scrollProgressRef: MutableRefObject<number>;
  paused: boolean;
  reducedMotion: boolean;
  isMobile: boolean;
  onSelectCube?: (label: string) => void;
}

export function FileMatrixScene({
  scrollProgressRef,
  paused,
  reducedMotion,
  isMobile,
  onSelectCube,
}: FileMatrixSceneProps) {
  const invalidate = useThree((state) => state.invalidate);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const latticeRef = useRef<THREE.Group | null>(null);
  const cubeRefs = useRef<(THREE.Group | null)[]>([]);
  const edgeMatRefs = useRef<(THREE.LineBasicMaterial | null)[]>([]);
  const clickPulseRef = useRef<Float32Array>(new Float32Array(27));
  const shieldGroupRef = useRef<THREE.Group | null>(null);
  const ring1Ref = useRef<THREE.Mesh | null>(null);
  const ring2Ref = useRef<THREE.Mesh | null>(null);
  const pdfDemoGroupRef = useRef<THREE.Group | null>(null);
  const mergeHalfARef = useRef<THREE.Mesh | null>(null);
  const mergeHalfBRef = useRef<THREE.Mesh | null>(null);
  const splitSheet1Ref = useRef<THREE.Mesh | null>(null);
  const splitSheet2Ref = useRef<THREE.Mesh | null>(null);
  const splitSheet3Ref = useRef<THREE.Mesh | null>(null);
  const instancedShardsRef = useRef<THREE.InstancedMesh | null>(null);
  const particlesRef = useRef<THREE.Points | null>(null);
  const smoothedScrollRef = useRef(0);
  const clockAccumRef = useRef(0);

  const specs = useMemo(() => buildMatrixSpecs(), []);

  const sharedBoxGeo = useMemo(() => new THREE.BoxGeometry(0.96, 0.96, 0.96), []);
  const sharedEdgesGeo = useMemo(() => new THREE.EdgesGeometry(sharedBoxGeo), [sharedBoxGeo]);

  const textures = useMemo(
    () => ({
      PDF: createFormatGlyphTexture("PDF", "#a855f7"),
      JPG: createFormatGlyphTexture("JPG", "#38bdf8"),
      PNG: createFormatGlyphTexture("PNG", "#22d3ee"),
      WEBP: createFormatGlyphTexture("WEBP", "#60a5fa"),
      halo: createRadialHaloTexture(),
    }),
    [],
  );

  // Starfield & floating ambient dust buffer
  const starCount = isMobile ? 220 : 620;
  const starGeo = useMemo(() => {
    const rand = mulberry32(991144);
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const cCyan = new THREE.Color("#38bdf8");
    const cViolet = new THREE.Color("#a855f7");
    const cWhite = new THREE.Color("#e2e8f0");

    for (let i = 0; i < starCount; i += 1) {
      positions[i * 3] = (rand() - 0.5) * 34;
      positions[i * 3 + 1] = (rand() - 0.5) * 24;
      positions[i * 3 + 2] = -2 - rand() * 20;

      const pick = rand();
      const color = pick < 0.36 ? cCyan : pick < 0.65 ? cViolet : cWhite;
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geometry;
  }, [starCount]);

  // Instanced orbiting micro-cubes (Section 8 instanced rendering optimization)
  const shardCount = isMobile ? 18 : 42;
  const shardSpecs = useMemo(() => {
    const rand = mulberry32(773311);
    return Array.from({ length: shardCount }, () => ({
      radius: 3.4 + rand() * 3.8,
      angle: rand() * Math.PI * 2,
      yOffset: (rand() - 0.5) * 4.5,
      speed: (0.12 + rand() * 0.25) * (rand() > 0.5 ? 1 : -1),
      scale: 0.045 + rand() * 0.08,
    }));
  }, [shardCount]);

  const dummyObj = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    return () => {
      sharedBoxGeo.dispose();
      sharedEdgesGeo.dispose();
      starGeo.dispose();
      textures.PDF.dispose();
      textures.JPG.dispose();
      textures.PNG.dispose();
      textures.WEBP.dispose();
      textures.halo.dispose();
    };
  }, [sharedBoxGeo, sharedEdgesGeo, starGeo, textures]);

  function handleCubeClick(spec: CubeNodeSpec) {
    clickPulseRef.current[spec.id] = 1.0;
    invalidate();
    if (!onSelectCube) return;
    const labelMap: Record<CubeFileKind, string> = {
      pdf: "PDF Engine · Merge, Split & Vector Pages",
      jpg: "JPG Pipeline · Lossy Quality & Target KB",
      png: "PNG Alpha Matrix · Transparency Preserved",
      webp: "WebP Codec · Lossy & Lossless Compression",
      core: "Worker Node · Isolated Zero-Egress Container",
    };
    onSelectCube(labelMap[spec.kind]);
  }

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const activeMotion = !paused && !reducedMotion;
    if (activeMotion) {
      clockAccumRef.current += dt;
    }
    const t = clockAccumRef.current;

    // Smooth scroll synchronization
    const targetScroll = scrollProgressRef.current;
    smoothedScrollRef.current = reducedMotion
      ? targetScroll
      : THREE.MathUtils.lerp(smoothedScrollRef.current, targetScroll, 1 - Math.exp(-dt * 6));
    const s = smoothedScrollRef.current;

    // Compute normalized weights across the 5 storytelling sections
    const wHero = Math.max(0, 1 - Math.abs(s - 0.0) / 0.24);
    const wImage = Math.max(0, 1 - Math.abs(s - 0.27) / 0.2);
    const wPdf = Math.max(0, 1 - Math.abs(s - 0.52) / 0.2);
    const wPrivacy = Math.max(0, 1 - Math.abs(s - 0.76) / 0.2);
    const wCta = Math.max(0, (s - 0.84) / 0.16);

    // Camera choreography across scroll story + subtle mouse parallax
    const parallaxX = activeMotion ? state.pointer.x * 0.55 : 0;
    const parallaxY = activeMotion ? state.pointer.y * 0.35 : 0;

    const camX = isMobile ? 0 : 1.05 * wHero + 0.55 * wImage - 0.2 * wPrivacy;
    let camY = 0.25 * wHero + 0.1 * wImage + 0.35 * wPrivacy + 0.8 * wCta;
    let camZ = 8.4 - wImage * 2.5 - wPdf * 1.4 - wPrivacy * 0.7 + wCta * 3.1;
    if (isMobile) {
      camZ += 2.2;
      camY += 0.35;
    }

    const cam = cameraRef.current;
    if (cam) {
      cam.position.x = THREE.MathUtils.lerp(cam.position.x, camX + parallaxX, 0.1);
      cam.position.y = THREE.MathUtils.lerp(cam.position.y, camY + parallaxY, 0.1);
      cam.position.z = THREE.MathUtils.lerp(cam.position.z, camZ, 0.1);
      const lookX = isMobile ? 0 : -0.75 * wHero - 0.25 * wImage;
      cam.lookAt(lookX, 0.05, 0);
    }

    // Overall lattice subtle rotation
    if (latticeRef.current) {
      const targetRotY =
        (activeMotion ? t * 0.12 : 0.38) + s * 1.35 + (activeMotion ? state.pointer.x * 0.2 : 0);
      const targetRotX = 0.22 - s * 0.18 + (activeMotion ? -state.pointer.y * 0.12 : 0);
      latticeRef.current.rotation.y = THREE.MathUtils.lerp(
        latticeRef.current.rotation.y,
        targetRotY,
        0.08,
      );
      latticeRef.current.rotation.x = THREE.MathUtils.lerp(
        latticeRef.current.rotation.x,
        targetRotX,
        0.08,
      );
      latticeRef.current.scale.setScalar(1 - wPdf * 0.22 - wPrivacy * 0.16);
    }

    // Individual cube animation: floating, scroll transformation, click spin
    for (let i = 0; i < specs.length; i += 1) {
      const cube = cubeRefs.current[i];
      const edgeMat = edgeMatRefs.current[i];
      const spec = specs[i];
      if (!cube) continue;

      if (clickPulseRef.current[i] > 0.001) {
        clickPulseRef.current[i] = Math.max(0, clickPulseRef.current[i] - dt * 1.6);
      }
      const pulse = clickPulseRef.current[i];

      const floatY = activeMotion ? Math.sin(t * spec.floatSpeed + spec.floatPhase) * 0.12 : 0;

      // In Image Studio, featured image cubes pull cleanly forward; core cubes expand/recede slightly
      const isImg = spec.kind === "jpg" || spec.kind === "png" || spec.kind === "webp";
      const imageSpreadX = isImg
        ? (spec.gridX - 1) * 0.45 * wImage
        : spec.basePos[0] * 0.25 * wImage;
      const imageForwardZ = isImg ? 0.9 * wImage : -0.6 * wImage;

      // In PDF Studio, flatten cubes toward slim sheet profiles
      const scaleX = 1 + pulse * 0.26 + wPdf * 0.15;
      const scaleY = spec.heightScale + pulse * 0.26 + wPdf * 0.32;
      const scaleZ = 1 + pulse * 0.26 - wPdf * 0.78;

      cube.position.set(
        spec.basePos[0] + imageSpreadX,
        spec.basePos[1] + floatY,
        spec.basePos[2] + imageForwardZ,
      );
      cube.scale.set(scaleX, Math.max(0.2, scaleY), Math.max(0.14, scaleZ));
      cube.rotation.y = pulse * Math.PI * 2 + (isImg ? wImage * 0.18 * Math.sin(t + i) : 0);
      cube.rotation.x = pulse * Math.PI * 0.5;

      if (edgeMat) {
        edgeMat.opacity = THREE.MathUtils.clamp(
          0.78 + pulse * 0.22 + wImage * (isImg ? 0.2 : -0.15),
          0.35,
          1,
        );
      }
    }

    // Section 3 PDF Merge & Split 3D Folios (active during PDF Studio section)
    if (pdfDemoGroupRef.current) {
      const pdfAlpha = THREE.MathUtils.clamp(wPdf * 1.35, 0, 1);
      pdfDemoGroupRef.current.visible = pdfAlpha > 0.02;
      pdfDemoGroupRef.current.scale.setScalar(0.65 + pdfAlpha * 0.42);
      const mergeOsc = activeMotion ? (Math.sin(t * 1.4) + 1) * 0.5 : 0.85;
      if (mergeHalfARef.current && mergeHalfBRef.current) {
        mergeHalfARef.current.position.x = -1.65 - (1 - mergeOsc) * 0.55;
        mergeHalfBRef.current.position.x = -1.05 + (1 - mergeOsc) * 0.55;
      }
      if (splitSheet1Ref.current && splitSheet2Ref.current && splitSheet3Ref.current) {
        const fan = activeMotion ? 0.3 + Math.sin(t * 1.1) * 0.18 : 0.42;
        splitSheet1Ref.current.position.x = 1.15 - fan;
        splitSheet2Ref.current.position.x = 1.35;
        splitSheet3Ref.current.position.x = 1.55 + fan;
      }
    }

    // Section 4 Protective Shield Cage
    if (shieldGroupRef.current) {
      const shieldAlpha = THREE.MathUtils.clamp(wPrivacy * 1.35 + wCta * 0.35, 0, 1);
      shieldGroupRef.current.visible = shieldAlpha > 0.02;
      shieldGroupRef.current.scale.setScalar(0.75 + shieldAlpha * 0.42 + wCta * 0.25);
      if (activeMotion) {
        shieldGroupRef.current.rotation.y = t * 0.22;
        shieldGroupRef.current.rotation.z = t * 0.09;
      }
      if (ring1Ref.current && ring2Ref.current && activeMotion) {
        ring1Ref.current.rotation.x = t * 0.35;
        ring2Ref.current.rotation.y = -t * 0.28;
      }
    }

    // Instanced floating geometric shards
    if (instancedShardsRef.current) {
      for (let i = 0; i < shardSpecs.length; i += 1) {
        const sp = shardSpecs[i];
        const a = sp.angle + (activeMotion ? t * sp.speed : 0);
        dummyObj.position.set(
          Math.cos(a) * sp.radius,
          sp.yOffset + (activeMotion ? Math.sin(t * 0.5 + i) * 0.25 : 0),
          Math.sin(a) * sp.radius - 0.8,
        );
        dummyObj.rotation.set(a * 0.7, a, 0);
        dummyObj.scale.setScalar(sp.scale);
        dummyObj.updateMatrix();
        instancedShardsRef.current.setMatrixAt(i, dummyObj.matrix);
      }
      instancedShardsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (particlesRef.current && activeMotion) {
      particlesRef.current.rotation.y = t * 0.018;
    }
  });

  return (
    <>
      <PerspectiveCamera
        makeDefault
        ref={cameraRef}
        position={[1.05, 0.25, 8.4]}
        fov={44}
        near={0.1}
        far={80}
      />
      <color attach="background" args={["#020308"]} />
      <fogExp2 attach="fog" args={["#020308", 0.048]} />

      {/* Lighting: Soft electric blue, cyan, and violet illumination */}
      <ambientLight intensity={0.42} color="#1e293b" />
      <pointLight position={[-3.5, 2.5, 5.5]} intensity={32} distance={18} color="#38bdf8" />
      <pointLight position={[4.5, -1.8, 4.5]} intensity={28} distance={18} color="#8b5cf6" />
      <pointLight position={[0, 0.5, -4.5]} intensity={42} distance={20} color="#2563eb" />
      <directionalLight position={[4, 6, 4]} intensity={1.1} color="#e2e8f0" />

      {/* Soft glowing atmospheric halo behind the structure */}
      <sprite position={[0.4, 0.2, -3.2]} scale={[14, 14, 1]}>
        <spriteMaterial map={textures.halo} transparent opacity={0.85} depthWrite={false} />
      </sprite>

      {/* Distant starfield & glowing ambient dust */}
      <points ref={particlesRef} geometry={starGeo}>
        <pointsMaterial
          size={isMobile ? 0.075 : 0.06}
          vertexColors
          transparent
          opacity={0.78}
          sizeAttenuation
          depthWrite={false}
        />
      </points>

      {/* Instanced orbiting micro-fragments */}
      <instancedMesh ref={instancedShardsRef} args={[undefined, undefined, shardCount]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.38} />
      </instancedMesh>

      {/* Central Interactive 3x3x3 File Matrix */}
      <group ref={latticeRef}>
        {specs.map((spec, idx) => (
          <group
            key={spec.id}
            ref={(el) => {
              cubeRefs.current[idx] = el;
            }}
            position={spec.basePos}
            onClick={(e) => {
              e.stopPropagation();
              handleCubeClick(spec);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              document.body.style.cursor = "auto";
            }}
          >
            {/* Dark solid metallic glass shell */}
            <mesh geometry={sharedBoxGeo} renderOrder={2}>
              <meshStandardMaterial
                color="#050814"
                roughness={0.2}
                metalness={0.85}
                transparent
                depthWrite={false}
                opacity={spec.kind === "core" ? 0.72 : 0.42}
              />
            </mesh>

            {/* Thin glowing neon wireframe edges */}
            <lineSegments geometry={sharedEdgesGeo} renderOrder={3}>
              <lineBasicMaterial
                ref={(el) => {
                  edgeMatRefs.current[idx] = el;
                }}
                color={spec.edgeHex}
                transparent
                opacity={0.88}
              />
            </lineSegments>

            {/* Internal 3D file artifact */}
            <InnerFileArt kind={spec.kind} textures={textures} />
          </group>
        ))}

        {/* Section 3: Floating 3D PDF Merge & Split Animation Assembly */}
        <group ref={pdfDemoGroupRef} visible={false}>
          <mesh ref={mergeHalfARef} position={[-1.65, 0, 1.8]}>
            <boxGeometry args={[0.72, 1.05, 0.06]} />
            <meshStandardMaterial color="#0f172a" emissive="#2563eb" emissiveIntensity={0.45} />
          </mesh>
          <mesh ref={mergeHalfBRef} position={[-1.05, 0, 1.88]}>
            <boxGeometry args={[0.72, 1.05, 0.06]} />
            <meshStandardMaterial color="#1e1b4b" emissive="#8b5cf6" emissiveIntensity={0.55} />
          </mesh>
          <mesh ref={splitSheet1Ref} position={[1.15, 0, 1.75]}>
            <boxGeometry args={[0.68, 0.98, 0.04]} />
            <meshStandardMaterial color="#0b1326" emissive="#22d3ee" emissiveIntensity={0.5} />
          </mesh>
          <mesh ref={splitSheet2Ref} position={[1.35, 0, 1.9]}>
            <boxGeometry args={[0.68, 0.98, 0.04]} />
            <meshStandardMaterial color="#0b1326" emissive="#38bdf8" emissiveIntensity={0.65} />
          </mesh>
          <mesh ref={splitSheet3Ref} position={[1.55, 0, 2.05]}>
            <boxGeometry args={[0.68, 0.98, 0.04]} />
            <meshStandardMaterial color="#1e1b4b" emissive="#a855f7" emissiveIntensity={0.5} />
          </mesh>
        </group>

        {/* Section 4: Protective Containment Cage for Privacy & Isolation */}
        <group ref={shieldGroupRef} visible={false}>
          <mesh>
            <icosahedronGeometry args={[3.15, 1]} />
            <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.28} />
          </mesh>
          <mesh ref={ring1Ref} rotation={[Math.PI / 3, 0, 0]}>
            <torusGeometry args={[3.45, 0.018, 8, 64]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.65} />
          </mesh>
          <mesh ref={ring2Ref} rotation={[0, Math.PI / 4, Math.PI / 2]}>
            <torusGeometry args={[3.72, 0.015, 8, 64]} />
            <meshBasicMaterial color="#8b5cf6" transparent opacity={0.55} />
          </mesh>
        </group>
      </group>
    </>
  );
}
