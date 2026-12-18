import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCw } from 'lucide-react';
import {
  BUILDING_SPEC_MAP,
  BUILDING_STATUS_LABELS,
  BuildingStatus,
  CityStatusFilter,
  GridCell,
  NonProjectTask,
  Project,
  ProjectStage,
  ProjectTodo,
  RotationDeg,
} from '../types/projectCity';
import {
  computeAutoStreets,
  getBuildingCells,
  getBuildingCenter,
  getEffectiveBuildingStatus,
  isPlacementValid,
  matchesCityFilter,
} from '../domain/cityRules';
import {
  buildAutoStreetGroup,
  buildCityCrittersGroup,
  buildCityResidentsGroup,
  buildFootprintHighlightGroup,
  buildProjectMeshGroup,
  buildSkyBirdsGroup,
  buildTreeMeshGroup,
  CELL_SIZE,
  CityAssetCache,
  CityCritterRig,
  CityResidentRig,
  createCityAssetCache,
  disposeObjectTree,
  SiteAnimRig,
  SkyBirdRig,
  TreeSwayRig,
} from './buildingModels';

export interface CityCanvas3DProps {
  projects: Project[];
  stages: ProjectStage[];
  todos: ProjectTodo[];
  nonProjectTasks: NonProjectTask[];
  isNight: boolean;
  completedWorkCount: number;
  statusFilter: CityStatusFilter;
  layoutMode: boolean;
  deleteMode: boolean;
  selectedProjectId: string | null;
  selectedTaskId: string | null;
  onEnterLayoutMode: () => void;
  onSelectProject: (projectId: string) => void;
  onSelectTask: (taskId: string) => void;
  onRequestDeleteProject: (projectId: string) => void;
  onCommitProjectMove: (
    projectId: string,
    placement: { gridX: number; gridZ: number; rotation: RotationDeg },
  ) => void;
  onCommitTaskMove: (taskId: string, placement: { gridX: number; gridZ: number }) => void;
  onInvalidDrop: (msg: string) => void;
}

interface DragState {
  kind: 'project' | 'task';
  id: string;
  originGridX: number;
  originGridZ: number;
  currentGridX: number;
  currentGridZ: number;
  rotation: RotationDeg;
  grabOffsetX: number;
  grabOffsetZ: number;
  valid: boolean;
}

interface HoldRingState {
  x: number;
  y: number;
  progress: number; // 0..1
}

interface HoverEntityState {
  kind: 'project' | 'task';
  id: string;
  x: number;
  y: number;
}

const HOLD_DURATION_MS = 1500; // Confirmed 1.5s long-press to start object drag
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _rayHit = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _ndc = new THREE.Vector2();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const CityCanvas3D: React.FC<CityCanvas3DProps> = ({
  projects,
  stages,
  todos,
  nonProjectTasks,
  isNight,
  completedWorkCount,
  statusFilter,
  layoutMode,
  deleteMode,
  selectedProjectId,
  selectedTaskId,
  onEnterLayoutMode,
  onSelectProject,
  onSelectTask,
  onRequestDeleteProject,
  onCommitProjectMove,
  onCommitTaskMove,
  onInvalidDrop,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [holdRing, setHoldRing] = useState<HoldRingState | null>(null);
  const [hoverEntity, setHoverEntity] = useState<HoverEntityState | null>(null);
  const [activeLayoutItem, setActiveLayoutItem] = useState<{
    kind: 'project' | 'task';
    id: string;
    screenX: number;
    screenY: number;
  } | null>(null);

  // Latest props ref so the persistent WebGL engine never tears down on React state changes
  const propsRef = useRef({
    projects,
    stages,
    todos,
    nonProjectTasks,
    isNight,
    completedWorkCount,
    statusFilter,
    layoutMode,
    deleteMode,
    selectedProjectId,
    selectedTaskId,
    onEnterLayoutMode,
    onSelectProject,
    onSelectTask,
    onRequestDeleteProject,
    onCommitProjectMove,
    onCommitTaskMove,
    onInvalidDrop,
  });
  propsRef.current = {
    projects,
    stages,
    todos,
    nonProjectTasks,
    isNight,
    completedWorkCount,
    statusFilter,
    layoutMode,
    deleteMode,
    selectedProjectId,
    selectedTaskId,
    onEnterLayoutMode,
    onSelectProject,
    onSelectTask,
    onRequestDeleteProject,
    onCommitProjectMove,
    onCommitTaskMove,
    onInvalidDrop,
  };

  // Three.js scene handles
  const engineRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.OrthographicCamera;
    renderer: THREE.WebGLRenderer;
    assetCache: CityAssetCache;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    streetsContainer: THREE.Group;
    entitiesContainer: THREE.Group;
    residentsContainer: THREE.Group;
    crittersContainer: THREE.Group;
    birdsContainer: THREE.Group;
    gridHelper: THREE.GridHelper;
    highlightContainer: THREE.Group;
    pickables: THREE.Object3D[];
    entityMap: Map<string, THREE.Group>;
    target: THREE.Vector3;
    desiredTarget: THREE.Vector3;
    zoom: number;
    desiredZoom: number;
    dragState: DragState | null;
    requestRender: () => void;
    rebuildWorld: () => void;
    updateDayNight: () => void;
    updateRotateHandlePosition: () => void;
  } | null>(null);

  // Deterministic night stars matching exact completedWorkCount (count === completed work!)
  const nightStars = useMemo(() => {
    const count = Math.max(0, Math.min(200, completedWorkCount));
    const list: { id: number; left: number; top: number; size: number; delay: number; bright: boolean }[] = [];
    for (let i = 0; i < count; i++) {
      // Golden-angle pseudo-random deterministic scatter around perimeter & upper sky
      const h1 = ((i * 2654435761) >>> 0) % 10000 / 10000;
      const h2 = (((i + 37) * 1597334677) >>> 0) % 10000 / 10000;
      const band = i % 3;
      let left = 5 + h1 * 90;
      let top = 5 + h2 * 28;
      if (band === 1) {
        // Left sky flank
        left = 3 + h1 * 24;
        top = 12 + h2 * 70;
      } else if (band === 2) {
        // Right sky flank
        left = 74 + h1 * 23;
        top = 12 + h2 * 64;
      }
      list.push({
        id: i,
        left,
        top,
        size: i % 4 === 0 ? 11 : i % 2 === 0 ? 7 : 4,
        delay: (i % 7) * 0.55,
        bright: i % 4 === 0,
      });
    }
    return list;
  }, [completedWorkCount]);

  // Rotate currently selected project 90° in Layout Mode
  const handleRotateSelected = () => {
    const eng = engineRef.current;
    if (!eng || !activeLayoutItem || activeLayoutItem.kind !== 'project') return;
    const p = propsRef.current.projects.find((item) => item.id === activeLayoutItem.id);
    if (!p) return;
    const nextRot = (((p.rotation + 90) % 360) as RotationDeg);
    const cells = getBuildingCells(p.modelType, p.gridX, p.gridZ, nextRot);
    if (
      !isPlacementValid(
        cells,
        propsRef.current.projects,
        propsRef.current.nonProjectTasks,
        p.id,
      )
    ) {
      propsRef.current.onInvalidDrop('旋轉後會與鄰近物件重疊，請先移至空方格');
      return;
    }
    propsRef.current.onCommitProjectMove(p.id, {
      gridX: p.gridX,
      gridZ: p.gridZ,
      rotation: nextRot,
    });
  };

  // Mount persistent WebGL engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Studio RoomEnvironment for soft clay reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Orthographic Isometric Camera
    const frustumBase = 17;
    const aspect = container.clientWidth / Math.max(1, container.clientHeight);
    const camera = new THREE.OrthographicCamera(
      (-frustumBase * aspect) / 2,
      (frustumBase * aspect) / 2,
      frustumBase / 2,
      -frustumBase / 2,
      0.1,
      200,
    );
    const target = new THREE.Vector3(0, 0, 0);
    const desiredTarget = new THREE.Vector3(0, 0, 0);
    const camOffset = new THREE.Vector3(26, 23.5, 26);
    camera.position.copy(target).add(camOffset);
    camera.lookAt(target);

    // Three-point warm/cool matte studio rig
    const hemiLight = new THREE.HemisphereLight('#FFFDF8', '#D8DEE6', 0.92);
    hemiLight.position.set(0, 30, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF5E6', 1.32);
    keyLight.position.set(16, 26, 12);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 90;
    const sd = 22;
    keyLight.shadow.camera.left = -sd;
    keyLight.shadow.camera.right = sd;
    keyLight.shadow.camera.top = sd;
    keyLight.shadow.camera.bottom = -sd;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight('#DCE9F5', 0.45);
    rimLight.position.set(-18, 14, -16);
    scene.add(rimLight);

    // Infinite-feeling ground shadow receiver
    const shadowFloorGeo = new THREE.PlaneGeometry(400, 400);
    shadowFloorGeo.rotateX(-Math.PI / 2);
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.14 });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.position.y = -0.005;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    // Townscaper translucent grid (moves cleanly in CELL_SIZE increments with camera target)
    const gridDivisions = 56;
    const gridHelper = new THREE.GridHelper(
      gridDivisions * CELL_SIZE,
      gridDivisions,
      '#9BA9B4',
      '#B5C2CC',
    );
    gridHelper.position.set(CELL_SIZE / 2, 0.02, CELL_SIZE / 2);
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.36;
      m.depthWrite = false;
    });
    gridHelper.visible = false;
    scene.add(gridHelper);

    const streetsContainer = new THREE.Group();
    const entitiesContainer = new THREE.Group();
    const residentsContainer = new THREE.Group();
    const crittersContainer = new THREE.Group();
    const highlightContainer = new THREE.Group();
    const birdsContainer = new THREE.Group();
    scene.add(streetsContainer);
    scene.add(entitiesContainer);
    scene.add(residentsContainer);
    scene.add(crittersContainer);
    scene.add(highlightContainer);
    scene.add(birdsContainer);

    const assetCache = createCityAssetCache(renderer.capabilities.getMaxAnisotropy());
    const entityMap = new Map<string, THREE.Group>();
    const pickables: THREE.Object3D[] = [];
    const siteAnimRigs: SiteAnimRig[] = [];
    const treeSwayRigs: TreeSwayRig[] = [];
    let cityResidents: CityResidentRig[] = [];
    let cityCritters: CityCritterRig[] = [];
    let skyBirds: SkyBirdRig[] = [];
    let lastBirdsNight: boolean | null = null;
    let lastBirdsCount = -1;

    const rebuildSkyBirds = (night: boolean, birdCount: number) => {
      if (lastBirdsNight === night && lastBirdsCount === birdCount) return;
      lastBirdsNight = night;
      lastBirdsCount = birdCount;
      while (birdsContainer.children.length > 0) {
        const ch = birdsContainer.children[0];
        birdsContainer.remove(ch);
        disposeObjectTree(ch);
      }
      const built = buildSkyBirdsGroup(night, birdCount);
      birdsContainer.add(built.group);
      skyBirds = built.birds;
    };

    // Continuous living city loop with software-WebGL fence pacing & visibility pause
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let frameId = 0;
    let disposed = false;
    let loopActive = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const engineState = {
      zoom: 1.0,
      desiredZoom: 1.0,
      dragState: null as DragState | null,
    };

    let lastRotateHandleKey = '';
    const updateRotateHandlePosition = () => {
      const st = engineState.dragState;
      const selectedId = st?.kind === 'project' ? st.id : propsRef.current.selectedProjectId;
      if (!propsRef.current.layoutMode || !selectedId) {
        if (lastRotateHandleKey !== '') {
          lastRotateHandleKey = '';
          setActiveLayoutItem(null);
        }
        return;
      }
      const proj = propsRef.current.projects.find((p) => p.id === selectedId);
      if (!proj) {
        if (lastRotateHandleKey !== '') {
          lastRotateHandleKey = '';
          setActiveLayoutItem(null);
        }
        return;
      }
      const gx = st && st.id === proj.id ? st.currentGridX : proj.gridX;
      const gz = st && st.id === proj.id ? st.currentGridZ : proj.gridZ;
      const rot = st && st.id === proj.id ? st.rotation : proj.rotation;
      const cells = getBuildingCells(proj.modelType, gx, gz, rot);
      const center = getBuildingCenter(cells);
      _projVec.set(center.cx * CELL_SIZE, 2.6, center.cz * CELL_SIZE).project(camera);
      const rect = renderer.domElement.getBoundingClientRect();
      const sx = Math.round((( _projVec.x + 1) / 2) * rect.width);
      const sy = Math.round((- (_projVec.y - 1) / 2) * rect.height);
      const nextKey = `${proj.id}:${sx}:${sy}`;
      if (nextKey !== lastRotateHandleKey) {
        lastRotateHandleKey = nextKey;
        setActiveLayoutItem({ kind: 'project', id: proj.id, screenX: sx, screenY: sy });
      }
    };

    const animateLivingCity = (elapsedSec: number, dt: number) => {
      const night = propsRef.current.isNight;

      // 1. Animate active construction & started building sites
      for (let i = 0; i < siteAnimRigs.length; i++) {
        const rig = siteAnimRigs[i];
        const t = elapsedSec + rig.phase;

        if (rig.kind === 'construction') {
          // Smooth crane boom sweep over the worksite
          rig.jibPivot.rotation.y = Math.sin(t * 0.58) * 0.68;

          // Trolley slides gently along jib
          const trolleyX = -0.82 + Math.sin(t * 0.92 + 0.6) * 0.24;
          rig.trolleyGroup.position.x = trolleyX;

          // Cable hoists concrete block smoothly up & down
          const cableLen = 0.62 + Math.sin(t * 1.15) * 0.26;
          rig.cableMesh.scale.y = cableLen;
          rig.payloadGroup.position.y = -cableLen;
          rig.payloadGroup.rotation.z = Math.cos(t * 0.58) * 0.14;
          rig.payloadGroup.rotation.y = Math.sin(t * 0.8) * 0.25;

          // Subtle safety beacon brightness modulation
          const pulse = 0.5 + 0.5 * Math.sin(t * 3.0);
          rig.beaconMat.emissiveIntensity = night ? 0.95 + pulse * 0.65 : 0.25 + pulse * 0.4;
        } else {
          // Started site: rotating miniature cement mixer drum
          rig.mixerDrum.rotation.y += dt * 2.4;
          const pulse = 0.5 + 0.5 * Math.sin(t * 2.6);
          rig.beaconMat.emissiveIntensity = night ? 0.85 + pulse * 0.55 : 0.2 + pulse * 0.35;
        }

        // Rising, expanding & fading miniature dust puffs
        for (let p = 0; p < rig.dustPuffs.length; p++) {
          const puff = rig.dustPuffs[p];
          const cycle = ((elapsedSec * 0.55 + puff.phase) % 1 + 1) % 1;
          puff.mesh.position.set(
            puff.baseX + Math.sin(elapsedSec * 1.4 + puff.phase) * 0.12,
            puff.baseY + cycle * 0.68,
            puff.baseZ + Math.cos(elapsedSec * 1.1 + puff.phase) * 0.1,
          );
          const sc = 0.55 + cycle * 0.95;
          puff.mesh.scale.setScalar(sc);
          const mat = puff.mesh.material as THREE.MeshStandardMaterial;
          mat.opacity = Math.sin(cycle * Math.PI) * (night ? 0.22 : 0.38);
        }
      }

      // 2. Gentle breeze sway on trees & saplings
      for (let i = 0; i < treeSwayRigs.length; i++) {
        const tree = treeSwayRigs[i];
        tree.pivot.rotation.z = Math.sin(elapsedSec * 1.45 + tree.phase) * tree.amplitude;
        tree.pivot.rotation.x = Math.cos(elapsedSec * 1.05 + tree.phase) * (tree.amplitude * 0.6);
      }

      // 3. Flock of miniature birds gliding & flapping across the sky around current viewport center
      const cx = target.x;
      const cz = target.z;
      for (let i = 0; i < skyBirds.length; i++) {
        const b = skyBirds[i];
        const a = elapsedSec * b.speed + b.phase;
        let x: number;
        let z: number;
        let vx: number;
        let vz: number;

        if (b.figureEight) {
          x = cx + b.offsetX + Math.sin(a) * b.orbitRadiusX;
          z = cz + b.offsetZ + Math.sin(a * 2) * b.orbitRadiusZ * 0.6;
          vx = Math.cos(a) * b.orbitRadiusX * b.speed;
          vz = Math.cos(a * 2) * 2 * b.orbitRadiusZ * 0.6 * b.speed;
        } else {
          x = cx + b.offsetX + Math.cos(a) * b.orbitRadiusX;
          z = cz + b.offsetZ + Math.sin(a) * b.orbitRadiusZ;
          vx = -Math.sin(a) * b.orbitRadiusX * b.speed;
          vz = Math.cos(a) * b.orbitRadiusZ * b.speed;
        }

        const y = b.baseY + Math.sin(elapsedSec * 1.15 + b.phase * 1.7) * b.bobAmp;
        b.group.position.set(x, y, z);
        b.group.rotation.y = Math.atan2(vx, vz);

        // Gentle pitch and banking into turns
        const climbRate = Math.cos(elapsedSec * 1.15 + b.phase * 1.7) * b.bobAmp;
        b.group.rotation.x = -climbRate * 0.16;
        b.group.rotation.z = b.figureEight ? Math.sin(a * 2) * 0.22 : -0.16;

        // Natural flapping burst alternating with brief peaceful glides
        const glideCycle = Math.sin(elapsedSec * 0.7 + b.phase * 2.1);
        const flapAmp = glideCycle > -0.35 ? 0.56 : 0.12;
        const flapAngle = Math.sin(elapsedSec * b.flapSpeed + b.phase * 3.0) * flapAmp + 0.08;
        b.leftWing.rotation.z = -flapAngle;
        b.rightWing.rotation.z = flapAngle;
      }

      // 4. Strolling miniature city residents along auto-generated streets & walkways
      for (let i = 0; i < cityResidents.length; i++) {
        const r = cityResidents[i];
        const count = r.waypoints.length;
        if (count < 2) continue;

        if (r.pauseTimer > 0) {
          r.pauseTimer = Math.max(0, r.pauseTimer - dt);
          // Relax limbs gently & look around peacefully while paused at a corner
          const relax = 1 - Math.exp(-8 * dt);
          r.leftLeg.rotation.x *= 1 - relax;
          r.rightLeg.rotation.x *= 1 - relax;
          r.leftArm.rotation.x *= 1 - relax;
          r.rightArm.rotation.x *= 1 - relax;
          r.bodyGroup.position.y *= 1 - relax;
          r.headGroup.rotation.y = Math.sin(elapsedSec * 1.6 + r.lookPhase) * 0.42;
          continue;
        }

        const wpA = r.waypoints[r.segIndex];
        const wpB = r.waypoints[(r.segIndex + 1) % count];
        const dx = wpB.x - wpA.x;
        const dz = wpB.z - wpA.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.001) {
          r.segIndex = (r.segIndex + 1) % count;
          r.segT = 0;
          continue;
        }

        r.segT += (r.speed * dt) / dist;
        if (r.segT >= 1) {
          r.segT = 0;
          r.segIndex = (r.segIndex + 1) % count;
          // Brief pleasant stroll pause at occasional corners
          if (((r.segIndex + i) % 3) === 0) {
            r.pauseTimer = 1.15 + ((i * 0.37) % 1.1);
          }
        }

        const curA = r.waypoints[r.segIndex];
        const curB = r.waypoints[(r.segIndex + 1) % count];
        const px = curA.x + (curB.x - curA.x) * r.segT;
        const pz = curA.z + (curB.z - curA.z) * r.segT;
        const py = curA.y + (curB.y - curA.y) * r.segT;
        r.group.position.set(px, py, pz);

        // Smoothly rotate citizen toward walking direction (shortest angular delta)
        const targetAngle = Math.atan2(curB.x - curA.x, curB.z - curA.z);
        let deltaAngle = targetAngle - r.facingAngle;
        while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
        while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
        r.facingAngle += deltaAngle * Math.min(1, dt * 8.5);
        r.group.rotation.y = r.facingAngle;

        // Articulated walk cycle: opposite arm/leg swing + gentle stride bounce
        r.walkPhase += dt * r.strideFreq;
        const swing = Math.sin(r.walkPhase) * 0.52;
        r.leftLeg.rotation.x = swing;
        r.rightLeg.rotation.x = -swing;
        r.leftArm.rotation.x = -swing * 0.65;
        r.rightArm.rotation.x = swing * 0.65;
        r.bodyGroup.position.y = Math.abs(Math.sin(r.walkPhase)) * 0.032;
        r.headGroup.rotation.y *= Math.max(0, 1 - dt * 6);
      }

      // 5. Living city critters (puppies, street cats, hopping bunnies unlocked by completions)
      for (let i = 0; i < cityCritters.length; i++) {
        const c = cityCritters[i];
        const count = c.waypoints.length;
        if (count < 2) continue;

        // Continuous tail wagging / swaying gives critters unmistakable warmth
        if (c.species === 'puppy') {
          c.tailPivot.rotation.z = Math.sin(elapsedSec * 10.5 + c.phase) * 0.52;
        } else if (c.species === 'cat') {
          c.tailPivot.rotation.z = Math.sin(elapsedSec * 3.1 + c.phase) * 0.34;
        } else {
          c.tailPivot.rotation.y = Math.sin(elapsedSec * 4.0 + c.phase) * 0.15;
        }

        if (c.pauseTimer > 0) {
          c.pauseTimer = Math.max(0, c.pauseTimer - dt);
          const relax = 1 - Math.exp(-8 * dt);
          c.bodyGroup.position.y *= 1 - relax;
          c.bodyGroup.rotation.x *= 1 - relax;
          if (c.legFL && c.legFR && c.legBL && c.legBR) {
            c.legFL.rotation.x *= 1 - relax;
            c.legFR.rotation.x *= 1 - relax;
            c.legBL.rotation.x *= 1 - relax;
            c.legBR.rotation.x *= 1 - relax;
          }
          c.headGroup.rotation.y = Math.sin(elapsedSec * 2.1 + c.phase) * 0.36;
          continue;
        }

        const wpA = c.waypoints[c.segIndex];
        const wpB = c.waypoints[(c.segIndex + 1) % count];
        const dist = Math.hypot(wpB.x - wpA.x, wpB.z - wpA.z);
        if (dist < 0.001) {
          c.segIndex = (c.segIndex + 1) % count;
          c.segT = 0;
          continue;
        }

        c.segT += (c.speed * dt) / dist;
        if (c.segT >= 1) {
          c.segT = 0;
          c.segIndex = (c.segIndex + 1) % count;
          if (((c.segIndex + i) % 2) === 0) {
            c.pauseTimer = 0.9 + ((i * 0.43) % 1.3);
          }
        }

        const curA = c.waypoints[c.segIndex];
        const curB = c.waypoints[(c.segIndex + 1) % count];
        c.group.position.set(
          curA.x + (curB.x - curA.x) * c.segT,
          curA.y + (curB.y - curA.y) * c.segT,
          curA.z + (curB.z - curA.z) * c.segT,
        );

        const targetAngle = Math.atan2(curB.x - curA.x, curB.z - curA.z);
        let deltaAngle = targetAngle - c.facingAngle;
        while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
        while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
        c.facingAngle += deltaAngle * Math.min(1, dt * 9.5);
        c.group.rotation.y = c.facingAngle;

        c.gaitPhase += dt * c.gaitFreq;
        c.headGroup.rotation.y *= Math.max(0, 1 - dt * 6);

        if (c.species === 'bunny') {
          const hop = Math.abs(Math.sin(c.gaitPhase));
          c.bodyGroup.position.y = hop * 0.14;
          c.bodyGroup.rotation.x = Math.cos(c.gaitPhase) * 0.18;
        } else if (c.legFL && c.legFR && c.legBL && c.legBR) {
          const trot = Math.sin(c.gaitPhase) * 0.55;
          c.legFL.rotation.x = trot;
          c.legBR.rotation.x = trot;
          c.legFR.rotation.x = -trot;
          c.legBL.rotation.x = -trot;
          c.bodyGroup.position.y = Math.abs(Math.sin(c.gaitPhase)) * 0.022;
        }
      }
    };

    let lastFrameTime = performance.now();
    let elapsedSimSec = 0;

    const renderFrame = (advanceAnim: boolean) => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      const dampFactor = isSoftwareGl ? 1 : 1 - Math.exp(-12 * dt);
      target.lerp(desiredTarget, dampFactor);
      engineState.zoom += (engineState.desiredZoom - engineState.zoom) * dampFactor;

      camera.zoom = engineState.zoom;
      camera.position.copy(target).add(camOffset);
      camera.lookAt(target);
      camera.updateProjectionMatrix();

      // Keep shadow frustum and infinite grid centered on current viewport target
      keyLight.position.set(target.x + 16, 26, target.z + 12);
      keyLight.target.position.copy(target);
      keyLight.target.updateMatrixWorld();

      const snapX = Math.round(target.x / CELL_SIZE) * CELL_SIZE + CELL_SIZE / 2;
      const snapZ = Math.round(target.z / CELL_SIZE) * CELL_SIZE + CELL_SIZE / 2;
      gridHelper.position.set(snapX, 0.02, snapZ);
      shadowFloor.position.set(target.x, -0.005, target.z);

      if (advanceAnim) {
        elapsedSimSec += dt;
      }
      animateLivingCity(elapsedSimSec, advanceAnim ? dt : 0);

      renderer.render(scene, camera);
      updateRotateHandlePosition();
    };

    const tick = () => {
      if (disposed || document.hidden) {
        loopActive = false;
        return;
      }
      loopActive = true;
      renderFrame(!prefersReducedMotion);

      if (prefersReducedMotion) {
        const needsMore =
          target.distanceToSquared(desiredTarget) > 0.0004 ||
          Math.abs(engineState.zoom - engineState.desiredZoom) > 0.001;
        if (!needsMore) {
          loopActive = false;
          return;
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const requestRender = () => {
      if (disposed || document.hidden) return;
      if (!loopActive) {
        lastFrameTime = performance.now();
        loopActive = true;
        frameId = requestAnimationFrame(tick);
      }
    };

    const onVisibilityChange = () => {
      if (!document.hidden && !disposed) {
        requestRender();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const updateDayNight = () => {
      const night = propsRef.current.isNight;
      if (night) {
        hemiLight.color.set('#8DA8C9');
        hemiLight.groundColor.set('#222E42');
        hemiLight.intensity = 0.78;
        keyLight.color.set('#BBD2F0');
        keyLight.intensity = 0.88;
        rimLight.color.set('#FFE0A3');
        rimLight.intensity = 0.36;
        shadowFloorMat.opacity = 0.28;
      } else {
        hemiLight.color.set('#FFFDF8');
        hemiLight.groundColor.set('#D8DEE6');
        hemiLight.intensity = 0.94;
        keyLight.color.set('#FFF5E6');
        keyLight.intensity = 1.32;
        rimLight.color.set('#DCE9F5');
        rimLight.intensity = 0.45;
        shadowFloorMat.opacity = 0.14;
      }
      gridMats.forEach((m) => {
        m.opacity = night ? 0.24 : 0.36;
      });
      requestRender();
    };

    const updateHighlight = (cells: GridCell[] | null, valid: boolean) => {
      while (highlightContainer.children.length > 0) {
        const ch = highlightContainer.children[0];
        highlightContainer.remove(ch);
        disposeObjectTree(ch);
      }
      if (cells && cells.length > 0) {
        highlightContainer.add(buildFootprintHighlightGroup(cells, valid));
      }
    };

    const rebuildWorld = () => {
      const { projects: curProjects, stages: curStages, todos: curTodos, nonProjectTasks: curTasks, isNight: night, statusFilter: filter, layoutMode: inLayout } =
        propsRef.current;

      gridHelper.visible = inLayout;

      // Clear previous streets & entities
      while (streetsContainer.children.length > 0) {
        const c = streetsContainer.children[0];
        streetsContainer.remove(c);
        disposeObjectTree(c);
      }
      while (entitiesContainer.children.length > 0) {
        const c = entitiesContainer.children[0];
        entitiesContainer.remove(c);
        disposeObjectTree(c);
      }
      while (residentsContainer.children.length > 0) {
        const c = residentsContainer.children[0];
        residentsContainer.remove(c);
        disposeObjectTree(c);
      }
      while (crittersContainer.children.length > 0) {
        const c = crittersContainer.children[0];
        crittersContainer.remove(c);
        disposeObjectTree(c);
      }
      entityMap.clear();
      pickables.length = 0;
      siteAnimRigs.length = 0;
      treeSwayRigs.length = 0;
      cityResidents = [];
      cityCritters = [];
      assetCache.windowMaterials.length = 0;
      assetCache.siteGlowMaterials.length = 0;

      // Compute effective placement taking any active drag into account
      const drag = engineState.dragState;
      const effectiveProjects = curProjects.map((p) =>
        drag && drag.kind === 'project' && drag.id === p.id
          ? { ...p, gridX: drag.currentGridX, gridZ: drag.currentGridZ, rotation: drag.rotation }
          : p,
      );
      const effectiveTasks = curTasks.map((t) =>
        drag && drag.kind === 'task' && drag.id === t.id
          ? { ...t, gridX: drag.currentGridX, gridZ: drag.currentGridZ }
          : t,
      );

      // 1. Auto-generated streets (gap 1-2 cells)
      const { streetCells, streetTreeTaskIds } = computeAutoStreets(
        effectiveProjects,
        effectiveTasks,
      );
      streetsContainer.add(buildAutoStreetGroup(streetCells, night));

      // 2. Projects (6 models x 4 states)
      let completedBuildingCount = 0;
      effectiveProjects.forEach((proj, pIdx) => {
        const pStages = curStages.filter((s) => s.projectId === proj.id);
        const pTodos = curTodos.filter((t) => t.projectId === proj.id);
        const effStatus = getEffectiveBuildingStatus(proj, pStages, pTodos);
        if (effStatus === 'completed') {
          completedBuildingCount += 1;
        }
        const dimmed = !matchesCityFilter(effStatus, filter);

        const group = buildProjectMeshGroup(proj.modelType, effStatus, assetCache, night, dimmed);
        const animRig = group.userData.animRig as SiteAnimRig | undefined;
        if (animRig) {
          animRig.phase = pIdx * 1.9;
          siteAnimRigs.push(animRig);
        }

        const isDraggingThis = drag?.kind === 'project' && drag.id === proj.id;
        group.position.set(
          proj.gridX * CELL_SIZE,
          isDraggingThis ? 0.42 : 0,
          proj.gridZ * CELL_SIZE,
        );
        // Three.js rotation.y is counter-clockwise; negative radians matches our clockwise (x,z) cell rotation!
        group.rotation.y = -(proj.rotation * Math.PI) / 180;
        group.userData = { entityKind: 'project', entityId: proj.id };
        group.traverse((child) => {
          child.userData = { entityKind: 'project', entityId: proj.id };
        });

        entitiesContainer.add(group);
        entityMap.set(`project:${proj.id}`, group);
        pickables.push(group);
      });

      // 3. Non-project Saplings & Grown Trees (1x1)
      effectiveTasks.forEach((task, tIdx) => {
        const isStreetTree = streetTreeTaskIds.has(task.id);
        const treeGroup = buildTreeMeshGroup(task.completed, task.treeVariant, isStreetTree);
        const swayPivot = treeGroup.userData.swayPivot as THREE.Group | undefined;
        if (swayPivot) {
          treeSwayRigs.push({
            pivot: swayPivot,
            phase: tIdx * 1.35 + (task.gridX * 0.5 + task.gridZ * 0.3),
            amplitude: task.completed ? 0.026 : 0.048,
          });
        }

        const isDraggingThis = drag?.kind === 'task' && drag.id === task.id;
        treeGroup.position.set(
          task.gridX * CELL_SIZE,
          isDraggingThis ? 0.38 : 0,
          task.gridZ * CELL_SIZE,
        );
        treeGroup.userData = { entityKind: 'task', entityId: task.id };
        treeGroup.traverse((child) => {
          child.userData = { entityKind: 'task', entityId: task.id };
        });

        entitiesContainer.add(treeGroup);
        entityMap.set(`task:${task.id}`, treeGroup);
        pickables.push(treeGroup);
      });

      // 4. Progress-Unlocked Living Population (Residents + Street Critters + Sky Birds)
      // Rule: Every completed work item OR completed building unlocks +1 resident and brings more wildlife!
      const totalMilestones = propsRef.current.completedWorkCount + completedBuildingCount;
      const targetResidents = Math.min(24, totalMilestones);
      const targetCritters = Math.min(10, Math.floor(totalMilestones / 2));
      const targetBirds = Math.min(10, Math.floor((totalMilestones + 1) / 2));

      const occupiedCells = new Set<string>();
      effectiveProjects.forEach((proj) => {
        getBuildingCells(proj.modelType, proj.gridX, proj.gridZ, proj.rotation).forEach((c) => {
          occupiedCells.add(`${c.x},${c.z}`);
        });
      });
      effectiveTasks.forEach((task) => {
        occupiedCells.add(`${task.gridX},${task.gridZ}`);
      });

      const builtResidents = buildCityResidentsGroup(
        occupiedCells,
        streetCells,
        night,
        targetResidents,
      );
      residentsContainer.add(builtResidents.group);
      cityResidents = builtResidents.residents;

      const builtCritters = buildCityCrittersGroup(
        occupiedCells,
        streetCells,
        night,
        targetCritters,
      );
      crittersContainer.add(builtCritters.group);
      cityCritters = builtCritters.critters;

      rebuildSkyBirds(night, targetBirds);

      // Update active footprint highlight
      if (drag) {
        const cells: GridCell[] =
          drag.kind === 'project'
            ? getBuildingCells(
                curProjects.find((p) => p.id === drag.id)?.modelType ?? 'apartment_teal',
                drag.currentGridX,
                drag.currentGridZ,
                drag.rotation,
              )
            : [{ x: drag.currentGridX, z: drag.currentGridZ }];
        updateHighlight(cells, drag.valid);
      } else if (inLayout && propsRef.current.selectedProjectId) {
        const sp = curProjects.find((p) => p.id === propsRef.current.selectedProjectId);
        if (sp) {
          updateHighlight(getBuildingCells(sp.modelType, sp.gridX, sp.gridZ, sp.rotation), true);
        } else {
          updateHighlight(null, true);
        }
      } else {
        updateHighlight(null, true);
      }

      requestRender();
    };

    // --- Pointer / Touch / Wheel Interaction Engine ---
    const raycaster = new THREE.Raycaster();
    const activePointers = new Map<number, { x: number; y: number }>();
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let isPanning = false;
    let panStartClientX = 0;
    let panStartClientY = 0;
    let panStartTarget = new THREE.Vector3();
    let pointerDownHit: { kind: 'project' | 'task'; id: string } | null = null;
    let pointerDownPos = { x: 0, y: 0 };
    let pointerMoved = false;

    // 1.5s Long-Press timer + visual ring animation
    let holdStartTime = 0;
    let holdRafId = 0;
    let holdTarget: { kind: 'project' | 'task'; id: string; clientX: number; clientY: number } | null =
      null;

    const cancelHold = () => {
      holdTarget = null;
      holdStartTime = 0;
      if (holdRafId) {
        cancelAnimationFrame(holdRafId);
        holdRafId = 0;
      }
      setHoldRing(null);
    };

    const getGroundPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_ndc, camera);
      const hit = raycaster.ray.intersectPlane(_groundPlane, _rayHit);
      return hit ? _rayHit.clone() : null;
    };

    const raycastEntity = (
      clientX: number,
      clientY: number,
    ): { kind: 'project' | 'task'; id: string } | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_ndc, camera);
      const hits = raycaster.intersectObjects(pickables, true);
      for (const h of hits) {
        const kind = h.object.userData?.entityKind as 'project' | 'task' | undefined;
        const id = h.object.userData?.entityId as string | undefined;
        if (kind && id) return { kind, id };
      }
      return null;
    };

    const startObjectDrag = (
      hit: { kind: 'project' | 'task'; id: string },
      clientX: number,
      clientY: number,
    ) => {
      const ground = getGroundPoint(clientX, clientY);
      if (!ground) return;
      if (hit.kind === 'project') {
        const p = propsRef.current.projects.find((item) => item.id === hit.id);
        if (!p) return;
        engineState.dragState = {
          kind: 'project',
          id: p.id,
          originGridX: p.gridX,
          originGridZ: p.gridZ,
          currentGridX: p.gridX,
          currentGridZ: p.gridZ,
          rotation: p.rotation,
          grabOffsetX: p.gridX * CELL_SIZE - ground.x,
          grabOffsetZ: p.gridZ * CELL_SIZE - ground.z,
          valid: true,
        };
      } else {
        const t = propsRef.current.nonProjectTasks.find((item) => item.id === hit.id);
        if (!t) return;
        engineState.dragState = {
          kind: 'task',
          id: t.id,
          originGridX: t.gridX,
          originGridZ: t.gridZ,
          currentGridX: t.gridX,
          currentGridZ: t.gridZ,
          rotation: 0,
          grabOffsetX: t.gridX * CELL_SIZE - ground.x,
          grabOffsetZ: t.gridZ * CELL_SIZE - ground.z,
          valid: true,
        };
      }
      isPanning = false;
      rebuildWorld();
    };

    const beginHoldTimer = (
      hit: { kind: 'project' | 'task'; id: string },
      clientX: number,
      clientY: number,
    ) => {
      cancelHold();
      holdTarget = { ...hit, clientX, clientY };
      holdStartTime = performance.now();
      const rect = renderer.domElement.getBoundingClientRect();

      const step = () => {
        if (!holdTarget) return;
        const elapsed = performance.now() - holdStartTime;
        const ratio = Math.min(1, elapsed / HOLD_DURATION_MS);
        // Only reveal subtle hold ring after 220ms so quick taps never flicker
        if (elapsed > 220) {
          setHoldRing({
            x: holdTarget.clientX - rect.left,
            y: holdTarget.clientY - rect.top,
            progress: ratio,
          });
        }
        if (ratio >= 1) {
          const confirmed = holdTarget;
          cancelHold();
          propsRef.current.onEnterLayoutMode();
          startObjectDrag({ kind: confirmed.kind, id: confirmed.id }, confirmed.clientX, confirmed.clientY);
          return;
        }
        holdRafId = requestAnimationFrame(step);
      };
      holdRafId = requestAnimationFrame(step);
    };

    let lastHoverRaycastAt = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      setHoverEntity(null);
      renderer.domElement.setPointerCapture(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2) {
        cancelHold();
        isPanning = false;
        const pts = Array.from(activePointers.values());
        pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        pinchStartZoom = engineState.desiredZoom;
        return;
      }

      pointerDownPos = { x: e.clientX, y: e.clientY };
      pointerMoved = false;
      const hit = raycastEntity(e.clientX, e.clientY);
      pointerDownHit = hit;

      if (propsRef.current.layoutMode && hit) {
        // Immediate drag inside Layout Mode
        startObjectDrag(hit, e.clientX, e.clientY);
        return;
      }

      if (!propsRef.current.layoutMode && !propsRef.current.deleteMode && hit) {
        // Start 1.5s hold timer on building/tree; if user moves finger/mouse first, transitions to pan
        beginHoldTimer(hit, e.clientX, e.clientY);
      }

      // Prepare map pan on empty ground (or if user drags before 1.5s hold completes)
      isPanning = true;
      panStartClientX = e.clientX;
      panStartClientY = e.clientY;
      panStartTarget.copy(desiredTarget);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) {
        // Hover tooltip + cursor update on mouse/pen hover (throttled to ~28ms)
        if (e.pointerType !== 'touch') {
          const now = performance.now();
          if (now - lastHoverRaycastAt < 28) return;
          lastHoverRaycastAt = now;

          const rect = renderer.domElement.getBoundingClientRect();
          const inside =
            e.clientX >= rect.left &&
            e.clientX <= rect.right &&
            e.clientY >= rect.top &&
            e.clientY <= rect.bottom;

          // Only show hover tooltip if pointer is directly over the WebGL canvas (not over HUD buttons/drawers)
          if (!inside || e.target !== renderer.domElement) {
            setHoverEntity((prev) => (prev ? null : prev));
            return;
          }

          const hover = raycastEntity(e.clientX, e.clientY);
          renderer.domElement.style.cursor = hover
            ? propsRef.current.layoutMode
              ? 'grab'
              : 'pointer'
            : 'grab';

          if (hover) {
            setHoverEntity({
              kind: hover.kind,
              id: hover.id,
              x: e.clientX - rect.left,
              y: e.clientY - rect.top,
            });
          } else {
            setHoverEntity((prev) => (prev ? null : prev));
          }
        }
        return;
      }
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Pinch zoom on 2 fingers
      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (pinchStartDist > 0) {
          engineState.desiredZoom = THREE.MathUtils.clamp(
            pinchStartZoom * (dist / pinchStartDist),
            0.45,
            2.4,
          );
          requestRender();
        }
        return;
      }

      const movedDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (movedDist > 8) {
        pointerMoved = true;
        cancelHold();
      }

      // Active object drag in Layout Mode (preview only; Firestore write happens on pointerup!)
      if (engineState.dragState) {
        const ground = getGroundPoint(e.clientX, e.clientY);
        if (!ground) return;
        const st = engineState.dragState;
        const nextX = Math.round((ground.x + st.grabOffsetX) / CELL_SIZE);
        const nextZ = Math.round((ground.z + st.grabOffsetZ) / CELL_SIZE);
        if (nextX !== st.currentGridX || nextZ !== st.currentGridZ) {
          st.currentGridX = nextX;
          st.currentGridZ = nextZ;
          const cells: GridCell[] =
            st.kind === 'project'
              ? getBuildingCells(
                  propsRef.current.projects.find((p) => p.id === st.id)?.modelType ??
                    'apartment_teal',
                  nextX,
                  nextZ,
                  st.rotation,
                )
              : [{ x: nextX, z: nextZ }];
          st.valid = isPlacementValid(
            cells,
            propsRef.current.projects,
            propsRef.current.nonProjectTasks,
            st.kind === 'project' ? st.id : undefined,
            st.kind === 'task' ? st.id : undefined,
          );
          rebuildWorld();
        }
        return;
      }

      // Infinite orthographic ground-plane pan
      if (isPanning && movedDist > 4) {
        const rect = renderer.domElement.getBoundingClientRect();
        const dx = e.clientX - panStartClientX;
        const dy = e.clientY - panStartClientY;
        const worldPerPx = (frustumBase / engineState.zoom) / Math.max(1, rect.height);
        // Project screen right & screen up vectors onto XZ plane
        const right = new THREE.Vector3(1, 0, -1).normalize();
        const forward = new THREE.Vector3(-1, 0, -1).normalize();
        desiredTarget
          .copy(panStartTarget)
          .addScaledVector(right, -dx * worldPerPx)
          .addScaledVector(forward, dy * worldPerPx * 1.48);
        requestRender();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      cancelHold();

      if (engineState.dragState) {
        const st = engineState.dragState;
        engineState.dragState = null;

        const changed = st.currentGridX !== st.originGridX || st.currentGridZ !== st.originGridZ;
        if (changed) {
          if (st.valid) {
            // Single commit write ONLY on drag release!
            if (st.kind === 'project') {
              propsRef.current.onCommitProjectMove(st.id, {
                gridX: st.currentGridX,
                gridZ: st.currentGridZ,
                rotation: st.rotation,
              });
            } else {
              propsRef.current.onCommitTaskMove(st.id, {
                gridX: st.currentGridX,
                gridZ: st.currentGridZ,
              });
            }
          } else {
            propsRef.current.onInvalidDrop('此位置已被其他建築或樹木佔用，已回到原位');
          }
        } else if (!pointerMoved && st.kind === 'project') {
          propsRef.current.onSelectProject(st.id);
        }
        rebuildWorld();
        isPanning = false;
        return;
      }

      if (!pointerMoved && pointerDownHit) {
        if (propsRef.current.deleteMode) {
          if (pointerDownHit.kind === 'project') {
            propsRef.current.onRequestDeleteProject(pointerDownHit.id);
          }
        } else if (pointerDownHit.kind === 'project') {
          propsRef.current.onSelectProject(pointerDownHit.id);
        } else {
          propsRef.current.onSelectTask(pointerDownHit.id);
        }
      }

      isPanning = false;
      pointerDownHit = null;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.91 : 1.1;
      engineState.desiredZoom = THREE.MathUtils.clamp(engineState.desiredZoom * factor, 0.45, 2.4);
      requestRender();
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      setWebglUnavailable(false);
      rebuildWorld();
    };

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      const nextAspect = w / h;
      camera.left = (-frustumBase * nextAspect) / 2;
      camera.right = (frustumBase * nextAspect) / 2;
      camera.top = frustumBase / 2;
      camera.bottom = -frustumBase / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };

    const onPointerLeave = () => {
      setHoverEntity(null);
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('webglcontextlost', onContextLost);
    dom.addEventListener('webglcontextrestored', onContextRestored);
    window.addEventListener('resize', onResize);

    engineRef.current = {
      scene,
      camera,
      renderer,
      assetCache,
      keyLight,
      hemiLight,
      rimLight,
      streetsContainer,
      entitiesContainer,
      residentsContainer,
      crittersContainer,
      birdsContainer,
      gridHelper,
      highlightContainer,
      pickables,
      entityMap,
      target,
      desiredTarget,
      zoom: 1,
      desiredZoom: 1,
      dragState: null,
      requestRender,
      rebuildWorld,
      updateDayNight,
      updateRotateHandlePosition,
    };

    updateDayNight();
    rebuildWorld();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    return () => {
      disposed = true;
      cancelHold();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('webglcontextlost', onContextLost);
      dom.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('resize', onResize);

      disposeObjectTree(streetsContainer);
      disposeObjectTree(entitiesContainer);
      disposeObjectTree(residentsContainer);
      disposeObjectTree(crittersContainer);
      disposeObjectTree(highlightContainer);
      disposeObjectTree(birdsContainer);
      shadowFloorGeo.dispose();
      shadowFloorMat.dispose();
      gridHelper.geometry.dispose();
      gridMats.forEach((m) => m.dispose());
      assetCache.dispose();
      envTex.dispose();
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
      engineRef.current = null;
    };
  }, []);

  // Sync reactive data / theme / layoutMode updates into the persistent 3D engine
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.updateDayNight();
    eng.rebuildWorld();
  }, [
    projects,
    stages,
    todos,
    nonProjectTasks,
    completedWorkCount,
    isNight,
    statusFilter,
    layoutMode,
    selectedProjectId,
    selectedTaskId,
  ]);

  // Clear hover tooltip when opening a detail drawer
  useEffect(() => {
    if (selectedProjectId || selectedTaskId) {
      setHoverEntity(null);
    }
  }, [selectedProjectId, selectedTaskId]);

  // Compute crisp hover tooltip data (Name, Type, Status) clamped safely inside viewport
  const hoverTooltipData = useMemo(() => {
    if (!hoverEntity) return null;
    const containerW = mountRef.current?.clientWidth ?? window.innerWidth;
    const containerH = mountRef.current?.clientHeight ?? window.innerHeight;
    const tooltipW = 224;
    const tooltipH = 92;

    const rawLeft = hoverEntity.x + 16;
    const rawTop = hoverEntity.y - tooltipH - 12;
    const left =
      rawLeft + tooltipW > containerW - 12
        ? Math.max(12, hoverEntity.x - tooltipW - 16)
        : Math.max(12, rawLeft);
    const top =
      rawTop < 64
        ? Math.min(containerH - tooltipH - 16, hoverEntity.y + 18)
        : rawTop;

    if (hoverEntity.kind === 'project') {
      const proj = projects.find((p) => p.id === hoverEntity.id);
      if (!proj) return null;
      const pStages = stages
        .filter((s) => s.projectId === proj.id)
        .sort((a, b) => a.order - b.order);
      const pTodos = todos.filter((t) => t.projectId === proj.id);
      const status: BuildingStatus = getEffectiveBuildingStatus(proj, pStages, pTodos);
      const activeStage = pStages.find((s) => s.status === 'active');
      const spec = BUILDING_SPEC_MAP[proj.modelType];
      const statusBase = BUILDING_STATUS_LABELS[status];
      const statusLabel =
        status !== 'completed' && activeStage ? `${statusBase} · ${activeStage.name}` : statusBase;
      const statusTone =
        status === 'completed'
          ? 'text-[#5CA6A8]'
          : status === 'ready'
            ? 'text-[#6E7278] dark:text-[#A2AFC2]'
            : 'text-[#E69C6C]';

      return {
        name: proj.name,
        typeLabel: `專案建築 · ${spec?.name ?? ''}`,
        statusLabel,
        statusTone,
        left,
        top,
      };
    }

    const task = nonProjectTasks.find((t) => t.id === hoverEntity.id);
    if (!task) return null;
    return {
      name: task.title,
      typeLabel: `非專案樹木 · ${task.category}`,
      statusLabel: task.completed ? '已完成 · 大樹' : '進行中 · 小樹苗',
      statusTone: task.completed ? 'text-[#5CA6A8]' : 'text-[#8FA97F]',
      left,
      top,
    };
  }, [hoverEntity, nonProjectTasks, projects, stages, todos]);

  return (
    <div
      className={`relative w-full h-full overflow-hidden transition-colors duration-700 ${
        isNight
          ? 'bg-[radial-gradient(ellipse_at_center,_#25324B_0%,_#1B2436_70%)]'
          : 'bg-[radial-gradient(ellipse_at_center,_#FFFFFF_0%,_#FAF9F6_68%)]'
      }`}
    >
      {/* Night Starry Sky Backdrop — exact star count matches my completed work total */}
      {isNight && nightStars.length > 0 && (
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          aria-hidden="true"
        >
          {nightStars.map((star) => (
            <span
              key={star.id}
              style={{
                left: `${star.left}%`,
                top: `${star.top}%`,
                width: `${star.size}px`,
                height: `${star.size}px`,
              }}
              className="absolute flex items-center justify-center"
            >
              {star.bright ? (
                <svg
                  viewBox="0 0 24 24"
                  className="w-full h-full text-[#FFE5A3] drop-shadow-[0_0_6px_rgba(255,216,133,0.75)]"
                  fill="currentColor"
                >
                  <path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2L12 2z" />
                </svg>
              ) : (
                <span className="block w-full h-full rounded-full bg-[#FFE9B8]/85 shadow-[0_0_6px_rgba(255,216,133,0.65)]" />
              )}
            </span>
          ))}
        </div>
      )}

      {/* Isolated persistent WebGL canvas mount */}
      <div ref={mountRef} className="relative z-[1] w-full h-full" />

      {/* WebGL fallback notice */}
      {webglUnavailable && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-6 text-center">
          <div className="max-w-sm rounded-2xl bg-white dark:bg-[#232E42] p-6 shadow-md border border-black/10 dark:border-white/10">
            <p className="text-base font-semibold">3D 城市視圖暫時無法使用 WebGL</p>
            <p className="mt-2 text-sm text-[#6E7278] dark:text-[#A2AFC2]">
              您仍可透過「專案」「時程」「我的工作」完整管理所有專案階段、待辦與工時。
            </p>
          </div>
        </div>
      )}

      {/* 1.5s Long-press radial progress indicator */}
      {holdRing && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
          style={{ left: holdRing.x, top: holdRing.y }}
        >
          <svg width="56" height="56" viewBox="0 0 56 56">
            <circle
              cx="28"
              cy="28"
              r="22"
              fill="rgba(58,59,60,0.28)"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="4"
            />
            <circle
              cx="28"
              cy="28"
              r="22"
              fill="none"
              stroke="#5CA6A8"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 22}
              strokeDashoffset={2 * Math.PI * 22 * (1 - holdRing.progress)}
              transform="rotate(-90 28 28)"
            />
          </svg>
        </div>
      )}

      {/* Floating 90° Rotate button in Layout Mode */}
      {layoutMode && activeLayoutItem && (
        <button
          type="button"
          onClick={handleRotateSelected}
          style={{
            left: Math.max(60, Math.min(window.innerWidth - 80, activeLayoutItem.screenX + 54)),
            top: Math.max(76, Math.min(window.innerHeight - 130, activeLayoutItem.screenY - 16)),
          }}
          className="absolute z-20 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 rounded-full bg-[#3A3B3C] dark:bg-[#2A3549] text-white px-3.5 py-2 text-xs font-semibold shadow-md border border-white/15 hover:bg-[#4B4D4F] active:scale-95 transition-transform whitespace-nowrap"
        >
          <RotateCw className="w-3.5 h-3.5" />
          旋轉 90°
        </button>
      )}

      {/* Hover Tooltip for Buildings & Trees: Name, Type, Status */}
      {hoverTooltipData && !holdRing && (
        <div
          role="tooltip"
          style={{
            left: hoverTooltipData.left,
            top: hoverTooltipData.top,
          }}
          className="pointer-events-none absolute z-20 w-56 rounded-2xl bg-white dark:bg-[#232E42] text-[#2B2D2F] dark:text-[#F3F5F8] border border-black/10 dark:border-white/14 shadow-lg px-3.5 py-2.5"
        >
          <p className="text-sm font-bold leading-snug truncate">{hoverTooltipData.name}</p>
          <div className="mt-1.5 space-y-0.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6E7278] dark:text-[#A2AFC2] shrink-0">類型</span>
              <span className="font-medium truncate text-right">{hoverTooltipData.typeLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6E7278] dark:text-[#A2AFC2] shrink-0">狀態</span>
              <span className={`font-semibold truncate text-right ${hoverTooltipData.statusTone}`}>
                {hoverTooltipData.statusLabel}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
