import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Glasses, MousePointerClick } from 'lucide-react';
import { COURT_WIDTH_M, COURT_LENGTH_M, COURT_TARGETS } from '../utils/courtGeometry';

/**
 * Three.js + WebXR AR Court Viewport.
 * - Supports immersive-ar WebXR session when hardware/browser supports it (Android Chrome + ARCore).
 * - Automatically runs a real-time 3D camera-overlay fallback over WebRTC video (or full 3D court in Demo Mode).
 * - Displays BWF half-court boundaries, virtual footprints, animated directional arrow, pulsing target rings, and live player marker.
 */
export default function ArCourtViewport({
  videoRef,
  cameraActive,
  demoMode,
  activeTargetKey,
  targetStatus = 'ACTIVE', // 'IDLE' | 'ACTIVE' | 'HIT' | 'MISS'
  playerPos = { x: 3.05, y: 3.45 },
  toleranceMeters = 0.65,
  webXrSupported = false,
  onCourtClick,
  showAllMarkers = true,
}) {
  const mountRef = useRef(null);
  const stateRef = useRef({
    activeTargetKey,
    targetStatus,
    playerPos,
    toleranceMeters,
    cameraActive,
    showAllMarkers,
  });
  const rendererRef = useRef(null);
  const [xrActive, setXrActive] = useState(false);
  const [xrError, setXrError] = useState('');

  useEffect(() => {
    stateRef.current = {
      activeTargetKey,
      targetStatus,
      playerPos,
      toleranceMeters,
      cameraActive,
      showAllMarkers,
    };
  }, [activeTargetKey, targetStatus, playerPos, toleranceMeters, cameraActive, showAllMarkers]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 360;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
    // Positioned safely ~3.2m behind the rear baseline looking toward the net
    camera.position.set(0, 4.45, 7.15);
    camera.lookAt(0, 0, -0.35);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.xr.enabled = true;
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const dirLight = new THREE.DirectionalLight(0x39ff14, 0.85);
    dirLight.position.set(3, 8, 4);
    scene.add(dirLight);

    // Coordinate conversion: BWF (x: 0..6.1, y: 0..6.7) -> Three.js (X: -3.05..3.05, Z: -3.35..3.35)
    const toThree = (cx, cy) => new THREE.Vector3(cx - COURT_WIDTH_M / 2, 0.02, cy - COURT_LENGTH_M / 2);

    const courtGroup = new THREE.Group();
    scene.add(courtGroup);

    // Semi-transparent court surface (opaque emerald in Demo Mode, subtle AR overlay over live camera)
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b4a33,
      roughness: 0.85,
      transparent: true,
      opacity: stateRef.current.cameraActive ? 0.24 : 0.88,
    });
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(COURT_WIDTH_M, COURT_LENGTH_M),
      floorMat
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.name = 'courtFloor';
    courtGroup.add(floorMesh);

    // BWF half-court boundary lines
    const lineMat = new THREE.LineBasicMaterial({ color: 0xeafff2 });
    const addLine = (x1, y1, x2, y2, mat = lineMat) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        toThree(x1, y1),
        toThree(x2, y2),
      ]);
      courtGroup.add(new THREE.Line(geo, mat));
    };

    // Outer doubles boundary
    addLine(0, 0, COURT_WIDTH_M, 0);
    addLine(COURT_WIDTH_M, 0, COURT_WIDTH_M, COURT_LENGTH_M);
    addLine(COURT_WIDTH_M, COURT_LENGTH_M, 0, COURT_LENGTH_M);
    addLine(0, COURT_LENGTH_M, 0, 0);
    // Singles sidelines (0.46m inset)
    addLine(0.46, 0, 0.46, COURT_LENGTH_M);
    addLine(COURT_WIDTH_M - 0.46, 0, COURT_WIDTH_M - 0.46, COURT_LENGTH_M);
    // Short service line (1.98m from net)
    addLine(0, 1.98, COURT_WIDTH_M, 1.98);
    // Doubles long service line (0.76m from rear baseline)
    addLine(0, COURT_LENGTH_M - 0.76, COURT_WIDTH_M, COURT_LENGTH_M - 0.76);
    // Center service line
    addLine(COURT_WIDTH_M / 2, 1.98, COURT_WIDTH_M / 2, COURT_LENGTH_M);

    // 3D Net bar at y = 0
    const netPostGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.55, 10);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
    const leftPost = new THREE.Mesh(netPostGeo, postMat);
    leftPost.position.set(-COURT_WIDTH_M / 2, 0.775, -COURT_LENGTH_M / 2);
    const rightPost = new THREE.Mesh(netPostGeo, postMat);
    rightPost.position.set(COURT_WIDTH_M / 2, 0.775, -COURT_LENGTH_M / 2);
    courtGroup.add(leftPost, rightPost);

    const netMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(COURT_WIDTH_M, 0.76),
      new THREE.MeshBasicMaterial({
        color: 0x39ff14,
        wireframe: true,
        transparent: true,
        opacity: 0.32,
      })
    );
    netMesh.position.set(0, 1.17, -COURT_LENGTH_M / 2);
    courtGroup.add(netMesh);

    // Static reference corner pads for all 6 directions + center base
    const padMeshes = {};
    Object.values(COURT_TARGETS).forEach((t) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.24, 0.31, 24),
        new THREE.MeshBasicMaterial({
          color: t.id === 'CENTER_BASE' ? 0x38bdf8 : 0x64748b,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      const p = toThree(t.x, t.y);
      ring.position.set(p.x, 0.025, p.z);
      courtGroup.add(ring);
      padMeshes[t.id] = ring;
    });

    // Active AR Target Beacon + Virtual Footprints Group
    const activeGroup = new THREE.Group();
    courtGroup.add(activeGroup);

    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x39ff14,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 36), outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.035;
    activeGroup.add(outerRing);

    const innerDiskMat = new THREE.MeshBasicMaterial({
      color: 0x39ff14,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.25,
    });
    const innerDisk = new THREE.Mesh(new THREE.CircleGeometry(0.44, 32), innerDiskMat);
    innerDisk.rotation.x = -Math.PI / 2;
    innerDisk.position.y = 0.03;
    activeGroup.add(innerDisk);

    // Virtual Footprints (Left + Right glowing shoe shapes inside active target)
    const createFootprint = (offsetX, offsetZ, tiltRad) => {
      const fp = new THREE.Group();
      const soleMat = new THREE.MeshBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.92 });
      const front = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.12, 4, 8), soleMat);
      front.rotation.x = Math.PI / 2;
      front.scale.set(1, 1, 0.12);
      front.position.set(0, 0.04, -0.06);
      const heel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.015, 12), soleMat);
      heel.position.set(0, 0.04, 0.11);
      fp.add(front, heel);
      fp.position.set(offsetX, 0, offsetZ);
      fp.rotation.y = tiltRad;
      return fp;
    };
    const leftFoot = createFootprint(-0.14, 0.05, 0.18);
    const rightFoot = createFootprint(0.14, -0.06, -0.18);
    activeGroup.add(leftFoot, rightFoot);

    // 3D Directional Arrow (shaft + cone pointing from player position to active target)
    const arrowGroup = new THREE.Group();
    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0x39ff14,
      emissive: 0x1e8f0a,
      roughness: 0.3,
    });
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 1.0), arrowMat);
    shaft.position.set(0, 0.08, 0.5);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 4), arrowMat);
    head.rotation.x = Math.PI / 2;
    head.position.set(0, 0.08, 1.18);
    arrowGroup.add(shaft, head);
    courtGroup.add(arrowGroup);

    // Live Player Ground Marker
    const playerGroup = new THREE.Group();
    const playerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.34, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    playerRing.rotation.x = -Math.PI / 2;
    playerRing.position.y = 0.05;
    const playerBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.16, 0.45, 16),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        transparent: true,
        opacity: 0.85,
      })
    );
    playerBeacon.position.y = 0.24;
    playerGroup.add(playerRing, playerBeacon);
    courtGroup.add(playerGroup);

    // Raycaster for interactive click-to-move in Demo Mode
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const handlePointerDown = (evt) => {
      if (!onCourtClick) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((evt.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((evt.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(floorMesh);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const cx = Math.max(0.2, Math.min(COURT_WIDTH_M - 0.2, pt.x + COURT_WIDTH_M / 2));
        const cy = Math.max(0.2, Math.min(COURT_LENGTH_M - 0.2, pt.z + COURT_LENGTH_M / 2));
        onCourtClick({ x: Number(cx.toFixed(2)), y: Number(cy.toFixed(2)) });
      }
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    // Animation loop (works for both standard 3D overlay and WebXR sessions)
    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      const elapsed = clock.getElapsedTime();
      const s = stateRef.current;

      floorMat.opacity = s.cameraActive ? 0.22 : 0.9;
      Object.values(padMeshes).forEach((m) => {
        m.visible = s.showAllMarkers;
      });

      // Update player marker
      const p3 = toThree(s.playerPos.x, s.playerPos.y);
      playerGroup.position.set(p3.x, 0, p3.z);

      // Update active target & directional arrow
      const target = s.activeTargetKey ? COURT_TARGETS[s.activeTargetKey] : null;
      if (target) {
        activeGroup.visible = true;
        const t3 = toThree(target.x, target.y);
        activeGroup.position.set(t3.x, 0, t3.z);

        const pulse = 1 + Math.sin(elapsed * 6.5) * 0.08;
        const radiusScale = Math.max(0.75, s.toleranceMeters / 0.65);
        outerRing.scale.set(pulse * radiusScale, pulse * radiusScale, 1);

        let colorHex = 0x39ff14;
        if (s.targetStatus === 'HIT') colorHex = 0x22ff88;
        else if (s.targetStatus === 'MISS') colorHex = 0xff3b5c;
        else if (s.targetStatus === 'ACTIVE') colorHex = 0x39ff14;

        outerRingMat.color.setHex(colorHex);
        innerDiskMat.color.setHex(colorHex);
        arrowMat.color.setHex(colorHex);

        // Position arrow between player and target
        const dist = p3.distanceTo(t3);
        if (dist > 0.55) {
          arrowGroup.visible = true;
          arrowGroup.position.set(p3.x, 0, p3.z);
          arrowGroup.lookAt(t3.x, 0, t3.z);
          const shaftLen = Math.max(0.35, Math.min(2.6, dist - 0.85));
          shaft.scale.z = shaftLen;
          shaft.position.z = shaftLen / 2 + 0.25;
          head.position.z = shaftLen + 0.42 + Math.sin(elapsed * 7) * 0.08;
        } else {
          arrowGroup.visible = false;
        }
      } else {
        activeGroup.visible = false;
        arrowGroup.visible = false;
      }

      renderer.render(scene, camera);
    });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.setAnimationLoop(null);
      renderer.dispose();
    };
  }, [onCourtClick]);

  const toggleWebXrSession = async () => {
    setXrError('');
    if (!navigator.xr || !rendererRef.current) {
      setXrError('WebXR not available on this device; using 3D camera-overlay fallback.');
      return;
    }
    try {
      const currentSession = rendererRef.current.xr.getSession();
      if (currentSession) {
        await currentSession.end();
        setXrActive(false);
        return;
      }
      const session = await navigator.xr.requestSession('immersive-ar', {
        optionalFeatures: ['local-floor', 'hit-test'],
      });
      session.addEventListener('end', () => setXrActive(false));
      await rendererRef.current.xr.setSession(session);
      setXrActive(true);
    } catch (err) {
      setXrError(err?.message || 'Unable to launch WebXR session; staying in 3D Camera Overlay mode.');
    }
  };

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-obsidian-950 shadow-2xl">
      {/* Underlying live camera feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`absolute inset-0 h-full w-full object-cover transition-opacity ${
          cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Three.js 3D AR / Overlay Canvas */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Top Overlay Badges */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2">
        <span className="rounded-lg border border-slate-700/80 bg-obsidian-950/80 px-2.5 py-1 text-[11px] font-semibold text-slate-200 backdrop-blur-md">
          {xrActive
            ? 'WebXR Immersive XR'
            : cameraActive
            ? '3D Camera XR Overlay'
            : '3D Virtual Court (Demo)'}
        </span>
        {demoMode && (
          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 backdrop-blur-md">
            <MousePointerClick className="h-3 w-3" />
            Click / Tap court to move player
          </span>
        )}
      </div>

      {/* WebXR Launch Button (when supported) */}
      {webXrSupported && (
        <button
          type="button"
          onClick={toggleWebXrSession}
          className="absolute top-3 right-3 btn-neon px-3 py-1.5 text-xs"
        >
          <Glasses className="h-3.5 w-3.5" />
          {xrActive ? 'Exit WebXR' : 'Enter WebXR'}
        </button>
      )}

      {xrError && (
        <div className="absolute bottom-3 left-3 right-3 rounded-lg bg-rose-500/20 border border-rose-500/40 px-3 py-1.5 text-xs text-rose-200">
          {xrError}
        </div>
      )}
    </div>
  );
}
