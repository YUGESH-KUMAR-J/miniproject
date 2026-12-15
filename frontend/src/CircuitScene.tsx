import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, Line, OrbitControls, RoundedBox } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";

type CircuitPart = { id: string; catalog_id: string };
type CircuitNet = { id: string; label: string; pins: string[]; signal: string; nominal_v: number };
type CatalogItem = { component_id: string; name: string };

type CircuitSceneProps = {
  parts: CircuitPart[];
  nets: CircuitNet[];
  bom: CatalogItem[];
  selectedNet: string | null;
  onSelectNet: (id: string | null) => void;
};

const BOARD_ID = "uno";
const BOARD_POSITION = new THREE.Vector3(-2.2, 0.12, 0);
const BOARD_WIDTH = 2.45;
const BOARD_DEPTH = 1.55;
const BREADBOARD_X = 1.45;
const BREADBOARD_WIDTH = 3.35;
const BREADBOARD_DEPTH = 1.72;

function pinRef(pin: string): { partId: string; pinName: string } {
  const [partId, ...pinParts] = pin.split(".");
  return { partId, pinName: pinParts.join(".") };
}

function partName(part: CircuitPart, catalog: Map<string, string>): string {
  return catalog.get(part.catalog_id) ?? part.catalog_id.replace(/[._]/g, " ");
}

function netColor(net: CircuitNet): string {
  if (net.signal === "ground") return "#405c53";
  if (net.signal === "power") return "#e99b46";
  return "#18a9a2";
}

function Scene({ parts, nets, bom, selectedNet, onSelectNet }: CircuitSceneProps) {
  const board = parts.find((part) => part.catalog_id.startsWith("board."));
  const otherParts = parts.filter((part) => part.id !== board?.id && !part.catalog_id.startsWith("wire.") && !part.catalog_id.startsWith("breadboard."));
  const catalog = useMemo(() => new Map(bom.map((item) => [item.component_id, item.name])), [bom]);
  const componentColumns = Math.max(1, Math.ceil(otherParts.length / 4));
  const breadboardWidth = Math.max(BREADBOARD_WIDTH, componentColumns * 1.25 + 1.7);
  const breadboardX = Math.max(BREADBOARD_X, BOARD_POSITION.x + BOARD_WIDTH / 2 + breadboardWidth / 2 + 0.28);
  const componentPositions = useMemo(() => {
    const positions = new Map<string, THREE.Vector3>();
    const width = Math.max(BREADBOARD_WIDTH, componentColumns * 1.25 + 1.7);
    const centerX = Math.max(BREADBOARD_X, BOARD_POSITION.x + BOARD_WIDTH / 2 + width / 2 + 0.28);
    const firstX = centerX - width / 2 + 0.62;
    otherParts.forEach((part, index) => {
      const column = Math.floor(index / 4);
      const row = index % 4;
      positions.set(part.id, new THREE.Vector3(firstX + column * 1.22, 0.29, -0.57 + row * 0.38));
    });
    return positions;
  }, [componentColumns, otherParts]);

  const boardPins = useMemo(() => {
    const pins = [...new Set(nets.flatMap((net) => net.pins.map(pinRef).filter((ref) => ref.partId === (board?.id ?? BOARD_ID)).map((ref) => ref.pinName)))];
    return new Map(pins.map((pin, index) => [pin, index]));
  }, [board?.id, nets]);

  const pinsByPart = useMemo(() => {
    const pins = new Map<string, string[]>();
    nets.flatMap((net) => net.pins).forEach((pin) => {
      const ref = pinRef(pin);
      const partPins = pins.get(ref.partId) ?? [];
      if (!partPins.includes(ref.pinName)) partPins.push(ref.pinName);
      pins.set(ref.partId, partPins);
    });
    return pins;
  }, [nets]);

  const pinPosition = (partId: string, pinName: string): THREE.Vector3 | null => {
    if (partId === (board?.id ?? BOARD_ID)) {
      const index = boardPins.get(pinName);
      if (index === undefined) return null;
      const side = index % 2;
      const row = Math.floor(index / 2);
      const pinCountOnSide = Math.ceil(boardPins.size / 2);
      const x = BOARD_POSITION.x - BOARD_WIDTH * 0.36 + (row / Math.max(1, pinCountOnSide - 1)) * BOARD_WIDTH * 0.72;
      const z = side === 0 ? -BOARD_DEPTH * 0.5 - 0.055 : BOARD_DEPTH * 0.5 + 0.055;
      return new THREE.Vector3(x, 0.29, z);
    }

    const position = componentPositions.get(partId);
    if (!position) return null;
    const partPins = pinsByPart.get(partId) ?? [];
    const pinIndex = partPins.indexOf(pinName);
    if (pinIndex < 0) return null;
    const pinOffset = (pinIndex - (partPins.length - 1) / 2) * 0.11;
    return new THREE.Vector3(position.x + pinOffset, 0.34, position.z + 0.31);
  };

  const wireSegments = useMemo(() => nets.flatMap((net) => {
    const points = net.pins.map((pin) => {
      const ref = pinRef(pin);
      return pinPosition(ref.partId, ref.pinName);
    }).filter((position): position is THREE.Vector3 => position !== null);
    if (points.length < 2) return [];
    return points.slice(1).map((end, index) => {
      const start = points[index];
      const arcHeight = 0.55 + Math.min(0.65, start.distanceTo(end) * 0.11);
      const midpoint = new THREE.Vector3((start.x + end.x) / 2, arcHeight, (start.z + end.z) / 2);
      return {
        key: `${net.id}-${index}`,
        net,
        curve: new THREE.CatmullRomCurve3([
          start.clone(),
          new THREE.Vector3(start.x, arcHeight, start.z),
          midpoint,
          new THREE.Vector3(end.x, arcHeight, end.z),
          end.clone(),
        ]),
      };
    });
  }), [nets, boardPins, componentPositions, pinsByPart, board?.id]);

  return (
    <>
      <color attach="background" args={["#edf2ec"]} />
      <fog attach="fog" args={["#edf2ec", 12, 25]} />
      <ambientLight intensity={1.2} />
      <hemisphereLight args={["#ffffff", "#819884", 1.1]} />
      <directionalLight position={[4, 8, 5]} intensity={2.2} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <directionalLight position={[-5, 5, -4]} intensity={0.75} color="#c6e7dc" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.09, 0]} receiveShadow>
        <planeGeometry args={[30, 20]} />
        <meshStandardMaterial color="#edf2ec" roughness={0.93} />
      </mesh>
      <gridHelper args={[18, 54, "#d4dfd4", "#e0e8df"]} position={[0, -0.085, 0]} />
      <Board position={BOARD_POSITION} boardName={board ? partName(board, catalog) : "Controller board"} />
      <Breadboard position={new THREE.Vector3(breadboardX, 0.02, 0)} width={breadboardWidth} />
      <Html position={[breadboardX, 0.18, -0.91]} center distanceFactor={9} style={{ pointerEvents: "none" }}>
        <div className="scene-breadboard-label">BREADBOARD</div>
      </Html>
      {otherParts.map((part) => {
        const position = componentPositions.get(part.id);
        if (!position) return null;
        const connectedCount = pinsByPart.get(part.id)?.length ?? 0;
        const selected = nets.find((net) => net.pins.some((pin) => pin.startsWith(`${part.id}.`)));
        return (
          <Component
            key={part.id}
            part={part}
            name={partName(part, catalog)}
            position={position}
            connectedCount={connectedCount}
            selected={selectedNet !== null && selected?.id === selectedNet}
            onClick={() => onSelectNet(selected?.id ?? null)}
          />
        );
      })}
      {wireSegments.map((segment) => (
        <AnimatedWire
          key={segment.key}
          curve={segment.curve}
          color={netColor(segment.net)}
          highlighted={selectedNet === null || selectedNet === segment.net.id}
          label={selectedNet === segment.net.id ? `${segment.net.label} · ${segment.net.nominal_v === 0 ? "GND" : `${segment.net.nominal_v} V`}` : null}
          onClick={(event) => {
            event.stopPropagation();
            onSelectNet(selectedNet === segment.net.id ? null : segment.net.id);
          }}
        />
      ))}
      <OrbitControls
        makeDefault
        target={[(BOARD_POSITION.x + breadboardX) / 2, 0.15, 0]}
        minDistance={5}
        maxDistance={15}
        minPolarAngle={0.25}
        maxPolarAngle={Math.PI / 2.08}
        enableDamping
        dampingFactor={0.08}
      />
    </>
  );
}

function Board({ position, boardName }: { position: THREE.Vector3; boardName: string }) {
  return (
    <group position={position} rotation={[-0.035, -0.035, 0]}>
      <RoundedBox args={[BOARD_WIDTH, 0.14, BOARD_DEPTH]} radius={0.1} smoothness={3} castShadow receiveShadow>
        <meshStandardMaterial color="#167452" roughness={0.65} />
      </RoundedBox>
      <RoundedBox args={[1.18, 0.105, 0.83]} position={[-0.11, 0.122, -0.04]} radius={0.035} smoothness={2} castShadow>
        <meshStandardMaterial color="#202b2a" roughness={0.35} metalness={0.16} />
      </RoundedBox>
      <RoundedBox args={[0.52, 0.13, 0.39]} position={[0.67, 0.13, 0.12]} radius={0.035} smoothness={2} castShadow>
        <meshStandardMaterial color="#151d20" roughness={0.35} />
      </RoundedBox>
      <RoundedBox args={[0.55, 0.27, 0.47]} position={[-1.28, 0.13, -0.3]} radius={0.035} smoothness={2} castShadow>
        <meshStandardMaterial color="#c4cbd0" metalness={0.78} roughness={0.28} />
      </RoundedBox>
      <mesh position={[-1.28, 0.135, -0.3]}>
        <boxGeometry args={[0.35, 0.04, 0.29]} />
        <meshStandardMaterial color="#687980" metalness={0.48} roughness={0.38} />
      </mesh>
      {Array.from({ length: 14 }, (_, index) => {
        const x = -0.88 + index * 0.135;
        return (
          <group key={index}>
            <Pin x={x} z={-0.72} />
            <Pin x={x} z={0.72} />
          </group>
        );
      })}
      <mesh position={[-0.88, 0.217, -0.52]}>
        <boxGeometry args={[1.9, 0.028, 0.025]} />
        <meshStandardMaterial color="#dfbf57" metalness={0.65} roughness={0.3} />
      </mesh>
      <mesh position={[-0.88, 0.217, 0.52]}>
        <boxGeometry args={[1.9, 0.028, 0.025]} />
        <meshStandardMaterial color="#dfbf57" metalness={0.65} roughness={0.3} />
      </mesh>
      <mesh position={[0.87, 0.218, -0.53]}>
        <sphereGeometry args={[0.055, 14, 14]} />
        <meshStandardMaterial color="#20d29a" emissive="#148761" emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0.87, 0.218, -0.31]}>
        <sphereGeometry args={[0.045, 12, 12]} />
        <meshStandardMaterial color="#dfbf57" emissive="#9c7d18" emissiveIntensity={0.28} />
      </mesh>
      <Html position={[0, 0.24, 0.04]} center distanceFactor={8} style={{ pointerEvents: "none" }}>
        <div className="scene-board-label">{boardName}</div>
      </Html>
    </group>
  );
}

function Pin({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0.145, z]}>
      <mesh castShadow>
        <boxGeometry args={[0.085, 0.08, 0.085]} />
        <meshStandardMaterial color="#141b1a" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.055, 0]} castShadow>
        <cylinderGeometry args={[0.021, 0.021, 0.12, 8]} />
        <meshStandardMaterial color="#e2bb57" metalness={0.72} roughness={0.25} />
      </mesh>
    </group>
  );
}

function Breadboard({ position, width }: { position: THREE.Vector3; width: number }) {
  const holesRef = useRef<THREE.InstancedMesh>(null);
  const holes = useMemo(() => {
    const instances: [number, number, number][] = [];
    const count = Math.floor((width - 0.44) / 0.105);
    for (let column = 0; column < count; column += 1) {
      const x = -width / 2 + 0.22 + column * 0.105;
      for (let row = 0; row < 20; row += 1) {
        const z = -0.66 + Math.floor(row / 5) * 0.34 + (row % 5) * 0.045;
        instances.push([x, 0.105, z]);
      }
    }
    return instances;
  }, [width]);

  useEffect(() => {
    const mesh = holesRef.current;
    if (!mesh) return;
    const object = new THREE.Object3D();
    holes.forEach(([x, y, z], index) => {
      object.position.set(x, y, z);
      object.scale.set(1, 0.45, 1);
      object.updateMatrix();
      mesh.setMatrixAt(index, object.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [holes]);

  return (
    <group position={position}>
      <RoundedBox args={[width, 0.2, BREADBOARD_DEPTH]} radius={0.1} smoothness={3} castShadow receiveShadow>
        <meshStandardMaterial color="#f4f3e8" roughness={0.78} />
      </RoundedBox>
      <mesh position={[0, 0.104, 0]}>
        <boxGeometry args={[width - 0.35, 0.008, 0.075]} />
        <meshStandardMaterial color="#dce4da" />
      </mesh>
      {[-0.72, 0.72].map((z) => (
        <group key={z}>
          <mesh position={[0, 0.108, z]}>
            <boxGeometry args={[width - 0.35, 0.012, 0.028]} />
            <meshStandardMaterial color="#d96e5a" />
          </mesh>
          <mesh position={[0, 0.108, z + (z < 0 ? 0.06 : -0.06)]}>
            <boxGeometry args={[width - 0.35, 0.012, 0.028]} />
            <meshStandardMaterial color="#6488bc" />
          </mesh>
        </group>
      ))}
      <instancedMesh ref={holesRef} args={[undefined, undefined, holes.length]} receiveShadow>
        <cylinderGeometry args={[0.014, 0.014, 0.012, 8]} />
        <meshStandardMaterial color="#59645b" roughness={0.8} />
      </instancedMesh>
    </group>
  );
}

function Component({ part, name, position, connectedCount, selected, onClick }: {
  part: CircuitPart;
  name: string;
  position: THREE.Vector3;
  connectedCount: number;
  selected: boolean;
  onClick: (event: ThreeEvent<MouseEvent>) => void;
}) {
  const id = part.catalog_id.toLowerCase();
  const isLed = id.startsWith("led.");
  const isResistor = id.startsWith("resistor.");
  const isSensor = id.startsWith("sensor.");
  const isPirSensor = id === "sensor.pir_hc_sr501";
  const isDisplay = id.startsWith("display.");
  const baseColor = selected ? "#63d6ad" : "#38896b";
  return (
    <group position={position}>
      {isLed ? <Led /> : isResistor ? <Resistor /> : isPirSensor ? <PirSensor color={baseColor} /> : isSensor || isDisplay ? <Module color={baseColor} /> : <GenericPart color={baseColor} />}
      <mesh position={[0, 0.19, 0.03]} onClick={onClick}>
        <boxGeometry args={[0.76, 0.42, 0.76]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <Html position={[0, isLed ? 0.82 : 0.69, 0]} center distanceFactor={7} style={{ pointerEvents: "none" }}>
        <div className={`scene-part-label ${selected ? "selected" : ""}`}>
          <b>{name}</b>
          <span>{connectedCount} connected pins</span>
        </div>
      </Html>
    </group>
  );
}

function Module({ color }: { color: string }) {
  return (
    <>
      <RoundedBox args={[0.64, 0.055, 0.4]} radius={0.035} smoothness={2} castShadow>
        <meshStandardMaterial color={color} roughness={0.58} />
      </RoundedBox>
      <mesh position={[0, 0.045, -0.04]} castShadow>
        <boxGeometry args={[0.23, 0.035, 0.17]} />
        <meshStandardMaterial color="#263635" roughness={0.32} />
      </mesh>
      {[-0.11, 0, 0.11].map((x) => (
        <mesh key={x} position={[x, -0.035, 0.24]} castShadow>
          <cylinderGeometry args={[0.018, 0.018, 0.12, 8]} />
          <meshStandardMaterial color="#dcb758" metalness={0.7} roughness={0.28} />
        </mesh>
      ))}
    </>
  );
}

function PirSensor({ color }: { color: string }) {
  return (
    <>
      <RoundedBox args={[0.64, 0.055, 0.48]} radius={0.035} smoothness={2} castShadow>
        <meshStandardMaterial color={color} roughness={0.58} />
      </RoundedBox>
      <mesh position={[0, 0.22, -0.025]} castShadow>
        <sphereGeometry args={[0.22, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial color="#e8e5d6" roughness={0.35} clearcoat={0.5} />
      </mesh>
      {[-0.11, 0, 0.11].map((x) => (
        <mesh key={x} position={[x, -0.035, 0.29]} castShadow>
          <cylinderGeometry args={[0.018, 0.018, 0.12, 8]} />
          <meshStandardMaterial color="#dcb758" metalness={0.7} roughness={0.28} />
        </mesh>
      ))}
    </>
  );
}

function GenericPart({ color }: { color: string }) {
  return (
    <>
      <RoundedBox args={[0.48, 0.11, 0.32]} radius={0.035} smoothness={2} castShadow>
        <meshStandardMaterial color={color} roughness={0.55} />
      </RoundedBox>
      {[-0.12, 0.12].map((x) => (
        <mesh key={x} position={[x, -0.085, 0.2]}>
          <cylinderGeometry args={[0.014, 0.014, 0.17, 7]} />
          <meshStandardMaterial color="#d9b85e" metalness={0.7} roughness={0.25} />
        </mesh>
      ))}
    </>
  );
}

function Led() {
  return (
    <>
      <mesh position={[0, 0.13, 0]} castShadow>
        <sphereGeometry args={[0.105, 20, 16]} />
        <meshPhysicalMaterial color="#e45f4b" roughness={0.22} transmission={0.28} thickness={0.2} emissive="#d63820" emissiveIntensity={0.2} />
      </mesh>
      {[-0.05, 0.05].map((x) => (
        <mesh key={x} position={[x, -0.005, 0.17]}>
          <cylinderGeometry args={[0.012, 0.012, 0.28, 8]} />
          <meshStandardMaterial color="#c6c8c0" metalness={0.75} roughness={0.24} />
        </mesh>
      ))}
    </>
  );
}

function Resistor() {
  return (
    <>
      <mesh position={[0, 0.06, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.065, 0.065, 0.3, 14]} />
        <meshStandardMaterial color="#d8bd80" roughness={0.52} />
      </mesh>
      {[-0.125, -0.045, 0.035, 0.105].map((x, index) => (
        <mesh key={x} position={[x, 0.06, 0.001]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.067, 0.067, index === 3 ? 0.025 : 0.014, 14]} />
          <meshStandardMaterial color={["#7b473c", "#53362b", "#9d3e32", "#d4a451"][index]} roughness={0.45} />
        </mesh>
      ))}
      {[-0.25, 0.25].map((x) => (
        <mesh key={x} position={[x, 0.02, 0]}>
          <cylinderGeometry args={[0.009, 0.009, 0.24, 7]} />
          <meshStandardMaterial color="#c6c8c0" metalness={0.75} roughness={0.24} />
        </mesh>
      ))}
    </>
  );
}

function AnimatedWire({ curve, color, highlighted, label, onClick }: {
  curve: THREE.CatmullRomCurve3;
  color: string;
  highlighted: boolean;
  label: string | null;
  onClick: (event: ThreeEvent<MouseEvent>) => void;
}) {
  const pulse = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!pulse.current) return;
    const progress = (clock.elapsedTime * 0.17 + curve.points[0].x * 0.08) % 1;
    pulse.current.position.copy(curve.getPoint(progress));
  });

  return (
    <group>
      <mesh onClick={onClick}>
        <tubeGeometry args={[curve, 36, 0.025, 8, false]} />
        <meshStandardMaterial color={color} roughness={0.36} metalness={0.18} transparent opacity={highlighted ? 0.98 : 0.13} emissive={color} emissiveIntensity={highlighted ? 0.18 : 0} />
      </mesh>
      {highlighted && (
        <>
          <mesh ref={pulse} raycast={() => null}>
            <sphereGeometry args={[0.052, 12, 12]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <Line points={curve.getPoints(20)} color={color} lineWidth={0.7} transparent opacity={0.16} />
          {label && (
            <Html position={curve.getPoint(0.5)} center distanceFactor={8} style={{ pointerEvents: "none" }}>
              <div className="scene-wire-label">{label}</div>
            </Html>
          )}
        </>
      )}
    </group>
  );
}

export default function CircuitScene(props: CircuitSceneProps) {
  return (
    <div className="circuit-3d-scene">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{ position: [5.8, 7.5, 8.6], fov: 40, near: 0.1, far: 60 }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.toneMapping = THREE.ACESFilmicToneMapping;
        }}
      >
        <Suspense fallback={null}>
          <Scene {...props} />
        </Suspense>
      </Canvas>
      <div className="scene-controls-hint">DRAG TO ORBIT <span>·</span> SCROLL TO ZOOM</div>
    </div>
  );
}
