import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import { anatomyJoints, jointIds } from '@character-studio/shared-types';
import { commitLive, currentPose, dragJoint, patchPose, posedCharacter, usePosing } from '../runtime/posing';

const isFinger = (id: string) => /\d$/.test(id);
const bodyIds = jointIds.filter((id) => !isFinger(id));
const COLOR = { still: new THREE.Color('#b69cff'), picked: new THREE.Color('#ffc247'), over: new THREE.Color('#ffffff') };
/** How near the pointer must be to a joint, in pixels. */
const REACH = 13;

/** Joints to click, rings to turn them and a drag that pulls the body like a puppet. */
export const PoseHandles: React.FC = () => {
  const joint = usePosing((s) => s.joint), tool = usePosing((s) => s.tool), tab = usePosing((s) => s.tab), checking = usePosing((s) => s.check?.running);
  const gl = useThree((s) => s.gl), camera = useThree((s) => s.camera), controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;
  const proxy = useMemo(() => new THREE.Object3D(), []);
  const turning = useRef(false), ringOver = useRef(false), over = useRef<string | null>(null), shown = useRef<string[]>([]);
  const { dots, lines } = useMemo(() => {
    const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, opacity: 0.95, toneMapped: false }), jointIds.length);
    dots.frustumCulled = false;
    dots.renderOrder = 1000;
    dots.setColorAt(0, COLOR.still);
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(jointIds.length * 6), 3));
    const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: '#8b6cf0', depthTest: false, transparent: true, opacity: 0.5, toneMapped: false }));
    lines.frustumCulled = false;
    lines.renderOrder = 999;
    dots.userData.editorOnly = lines.userData.editorOnly = true;
    return { dots, lines };
  }, []);
  useEffect(() => () => {
    for (const o of [dots, lines]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
    dots.dispose();
  }, [dots, lines]);

  useFrame(() => {
    const rig = posedCharacter()?.rig;
    dots.visible = lines.visible = !!rig && !checking && tab !== 'face';
    if (!dots.visible || !rig) { shown.current = []; return; }
    const p = new THREE.Vector3(), q = new THREE.Vector3(), m = new THREE.Matrix4(), size = camera instanceof THREE.OrthographicCamera ? () => 4 / camera.zoom : (at: THREE.Vector3) => at.distanceTo(camera.position) * 0.0052;
    const near = (id: string) => rig.joints.has(id) && rig.pivot(id, p).distanceTo(camera.position) < 0.95;
    const hands = { left: tab === 'hands' || near('leftHand'), right: tab === 'hands' || near('rightHand') };
    shown.current = [...bodyIds, ...jointIds.filter((id) => isFinger(id) && hands[id.startsWith('left') ? 'left' : 'right'])].filter((id) => rig.joints.has(id));
    const line = lines.geometry.attributes.position as THREE.BufferAttribute;
    let segments = 0;
    shown.current.forEach((id, i) => {
      rig.pivot(id, p);
      const picked = id === joint, radius = size(p) * (isFinger(id) ? 0.55 : 1) * (picked ? 1.4 : 1);
      dots.setMatrixAt(i, m.makeScale(radius, radius, radius).setPosition(p));
      dots.setColorAt(i, picked ? COLOR.picked : id === over.current ? COLOR.over : COLOR.still);
      const above = rig.joints.get(id)!.parent;
      if (!above) return;
      rig.pivot(above, q);
      line.setXYZ(segments * 2, p.x, p.y, p.z);
      line.setXYZ(segments * 2 + 1, q.x, q.y, q.z);
      segments++;
    });
    dots.count = shown.current.length;
    dots.instanceMatrix.needsUpdate = true;
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
    line.needsUpdate = true;
    lines.geometry.setDrawRange(0, segments * 2);
    if (joint && rig.joints.has(joint) && !turning.current) {
      rig.pivot(joint, proxy.position);
      rig.axes(joint, proxy.quaternion);
      proxy.updateMatrixWorld();
    }
  });

  useEffect(() => {
    const canvas = gl.domElement, plane = new THREE.Plane(), ray = new THREE.Raycaster(), hit = new THREE.Vector3();
    let drag: { id: string; pointer: number; moved: boolean; x: number; y: number } | null = null;
    const where = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    };
    const pick = (e: PointerEvent) => {
      const rig = posedCharacter()?.rig;
      if (!rig || usePosing.getState().check?.running) return null;
      const box = canvas.getBoundingClientRect(), at = where(e), p = new THREE.Vector3();
      let found: string | null = null, best = REACH;
      for (const id of shown.current) {
        if (!rig.joints.has(id)) continue;
        rig.pivot(id, p).project(camera);
        const far = Math.hypot(((p.x - at.x) * box.width) / 2, ((p.y - at.y) * box.height) / 2);
        if (p.z < 1 && far < best) { best = far; found = id; }
      }
      return found;
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary || ringOver.current) return;
      const id = pick(e);
      if (!id) return;
      e.stopImmediatePropagation();
      usePosing.setState({ joint: id, playing: false });
      if (usePosing.getState().tool !== 'move') return;
      drag = { id, pointer: e.pointerId, moved: false, x: e.clientX, y: e.clientY };
      plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), posedCharacter()!.rig!.pivot(id));
      canvas.setPointerCapture(e.pointerId);
      if (controls) controls.enabled = false;
    };
    const move = (e: PointerEvent) => {
      if (!drag) {
        over.current = e.buttons ? null : pick(e);
        canvas.style.cursor = over.current ? (usePosing.getState().tool === 'move' ? 'grab' : 'pointer') : '';
        return;
      }
      if (e.pointerId !== drag.pointer || (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3)) return;
      drag.moved = true;
      canvas.style.cursor = 'grabbing';
      ray.setFromCamera(where(e), camera);
      if (ray.ray.intersectPlane(plane, hit)) dragJoint(drag.id, hit);
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      if (drag.moved) commitLive('drag:' + drag.id + e.timeStamp);
      drag = null;
      canvas.style.cursor = '';
      if (controls) controls.enabled = true;
    };
    canvas.addEventListener('pointerdown', down, true);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    return () => {
      canvas.removeEventListener('pointerdown', down, true);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.style.cursor = '';
      if (controls && drag) controls.enabled = true;
      usePosing.setState({ live: null });
    };
  }, [gl, camera, controls]);

  const motions = joint ? anatomyJoints[joint]?.motions : undefined;
  return (
    <>
      <primitive object={lines} />
      <primitive object={dots} />
      <primitive object={proxy} />
      {joint && motions && tool === 'rotate' && tab !== 'face' && !checking && (
        <TransformControls
          key={joint}
          object={proxy}
          mode="rotate"
          space="local"
          size={isFinger(joint) ? 0.42 : 0.62}
          showX={!!motions.flex}
          showY={!!motions.side}
          showZ={!!motions.twist}
          onChange={(e) => { ringOver.current = !!(e?.target as unknown as { axis: string | null } | undefined)?.axis; }}
          onMouseDown={() => { turning.current = true; usePosing.setState({ playing: false }); }}
          onObjectChange={() => {
            const rig = posedCharacter()?.rig;
            if (!rig || !turning.current) return;
            patchPose({ joints: { [joint]: rig.readAxes(joint, proxy.quaternion, rig.angles(joint, currentPose())) } }, joint, { live: true });
          }}
          onMouseUp={() => { turning.current = false; commitLive('turn:' + joint + performance.now()); }}
        />
      )}
    </>
  );
};
