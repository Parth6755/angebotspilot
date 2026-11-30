import { Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useReducedMotion } from "motion/react";
import { useMemo, useRef } from "react";
import * as THREE from "three";

const COLORS: Record<string, string> = { "CuZn39Pb3": "#d8a848", "POM-C": "#ece9e2", "EN AW-6060": "#c9ced6", "EN AW-7075": "#bcc3cc" };

function Part({ type, dims, material, holes, spin }: { type: string; dims: any; material: string; holes: number; spin: boolean }) {
  const g = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (spin && g.current) g.current.rotation.y += dt * 0.35; });
  const size = Math.max(...["diameter", "length", "width", "height"].map((k) => dims[k] || 0));
  const k = 3.4 / size;
  const lathe = useMemo(() => {
    if (type !== "turned") return null;
    const steps: { d: number; l: number }[] = dims.steps ?? [{ d: dims.diameter, l: dims.length }];
    const c = Math.min(...steps.map((s) => s.d)) * 0.04;
    const pts: THREE.Vector2[] = [new THREE.Vector2(0, 0)];
    let y = 0;
    for (const s of steps) {
      const r = s.d / 2;
      pts.push(new THREE.Vector2(r - c, y), new THREE.Vector2(r, y + c), new THREE.Vector2(r, y + s.l - c), new THREE.Vector2(r - c, y + s.l));
      y += s.l;
    }
    pts.push(new THREE.Vector2(0, y));
    const geo = new THREE.LatheGeometry(pts.map((p) => p.multiplyScalar(k)), 96);
    geo.center();
    const flat = geo.toNonIndexed();
    flat.computeVertexNormals();
    return flat;
  }, [type, dims, k]);
  const mat = <meshStandardMaterial color={COLORS[material] ?? "#aeb4bb"} metalness={material === "POM-C" ? 0 : 0.85} roughness={0.32} side={THREE.DoubleSide} />;
  return (
    <group ref={g}>
      {lathe ? <mesh geometry={lathe} rotation={[0, 0, Math.PI / 2]}>{mat}</mesh> : (
        <group>
          <mesh><boxGeometry args={[dims.length * k, dims.height * k, dims.width * k]} />{mat}</mesh>
          {holes > 0 && [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
            <mesh key={i} position={[x * dims.length * k * 0.38, 0, z * dims.width * k * 0.35]}>
              <cylinderGeometry args={[0.1, 0.1, dims.height * k + 0.01, 32]} /><meshStandardMaterial color="#111" roughness={0.9} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

export default function Part3D(p: { type: string; dims: any; material: string; holes: number }) {
  const reduce = useReducedMotion();
  return (
    <Canvas camera={{ position: [2.6, 2, 3.6], fov: 40 }} dpr={[1, 2]} aria-label="3D part">
      <ambientLight intensity={0.4} />
      <directionalLight position={[4, 6, 3]} intensity={1.4} />
      <Part {...p} spin={!reduce} />
      <Environment resolution={128}>
        <Lightformer intensity={3} position={[0, 4, 2]} scale={[6, 1.5, 1]} />
        <Lightformer intensity={2} color="#ff6b2c" position={[-5, 0, -1]} scale={[2, 4, 1]} />
        <Lightformer intensity={2} color="#74ccff" position={[5, 1, -1]} scale={[2, 4, 1]} />
        <Lightformer intensity={1.2} position={[0, -3, 3]} scale={[6, 1, 1]} />
      </Environment>
      <OrbitControls enablePan={false} enableZoom={false} />
    </Canvas>
  );
}
