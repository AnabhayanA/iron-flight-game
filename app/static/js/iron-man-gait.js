import * as THREE from "three";

export const WALK_STRIDE = 1.22;
export const RUN_STRIDE = 2.04;
const smooth = t => t * t * (3 - 2 * t);

// Distance per full left/right cycle, in the rig's native meters.
export function gaitSample(phase, running) {
  const stance = running ? .45 : .62;
  const stride = running ? RUN_STRIDE : WALK_STRIDE;
  const reach = stride * stance / 2;
  const p = ((phase % 1) + 1) % 1;
  if (p < stance) {
    const heel = Math.max(0, 1 - p / .09);
    const toe = Math.max(0, (p - stance + .13) / .13);
    return { forward: reach - p * stride, lift: heel * .028 + toe * .058,
      pitch: -.23 * heel + .46 * toe };
  }
  const swing = (p - stance) / (1 - stance);
  const roll = swing < .56 ? .46 * (1 - smooth(swing / .56)) : -.23 * smooth((swing - .56) / .44);
  return { forward: -reach + 2 * reach * smooth(swing),
    lift: Math.sin(Math.PI * swing) * (running ? .235 : .105) + THREE.MathUtils.lerp(.058, .028, swing),
    pitch: roll };
}

const up = new THREE.Vector3(0, 1, 0);
const forward = new THREE.Vector3(0, 0, 1);
const right = new THREE.Vector3(1, 0, 0);

function pointAlong(rest, direction) {
  const axis = up.clone().applyQuaternion(rest);
  return new THREE.Quaternion().setFromUnitVectors(axis, direction.normalize()).multiply(rest);
}

export function buildGroundClip(armor, name) {
  const find = name => armor.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
  const pelvis = find("pelvis");
  const spine = find("spine");
  const chest = find("chest");
  const legs = ["L", "R"].map(side => {
    const [thigh, shin, foot, arm, forearm] = ["thigh", "shin", "foot", "upper_arm", "forearm"]
      .map(bone => find(bone + "." + side));
    return {thigh, shin, foot, arm, forearm};
  });
  if (!pelvis || !spine || !chest || legs.some(leg => Object.values(leg).some(bone => !bone?.isBone))) return null;
  const touchdown = name === "Touchdown";
  const idle = name === "Idle";
  const planted = touchdown || idle;
  const running = name === "Run";
  const armorBasis = armor.getWorldQuaternion(new THREE.Quaternion());
  const bendAxis = bone => right.clone().applyQuaternion(armorBasis)
    .applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert());
  for (const leg of legs) { leg.armAxis = bendAxis(leg.arm); leg.elbowAxis = bendAxis(leg.forearm); }
  const duration = touchdown ? .55 : idle ? 2.8 : 1;
  const steps = 48;
  const times = [];
  const positions = [];
  const values = new Map();
  const record = (bone, quaternion) => {
    if (!values.has(bone)) values.set(bone, []);
    values.get(bone).push(...quaternion.toArray());
  };
  const rotate = (bone, x, y, z) => {
    record(bone, bone.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z))));
  };

  for (let frame = 0; frame <= steps; frame++) {
    const phase = frame / steps;
    times.push(phase * duration);
    const cycle = phase * Math.PI * 2;
    const sink = touchdown ? .125 * Math.sin(Math.PI * phase ** .64) ** 2
      : idle ? .014 + .004 * (1-Math.cos(cycle)) : .083 - (running ? .034 : .024) * Math.cos(cycle * 2);
    const sway = planted ? 0 : Math.cos(cycle);
    const pelvisPosition = pelvis.position.clone().add(new THREE.Vector3(.026 * sway,-sink,0));
    const pelvisRotation = pelvis.quaternion.clone()
      .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0,.11*sway,-.042*sway)));
    positions.push(...pelvisPosition.toArray());
    record(pelvis,pelvisRotation);
    rotate(spine, touchdown ? sink*1.05 : idle ? .012*Math.sin(cycle) : running ? .11 : .025,-.09*sway, .028*sway);
    rotate(chest, touchdown ? sink*.46 : idle ? -.008*Math.sin(cycle) : 0,-.055*sway,.015*sway);

    legs.forEach(({thigh, shin, foot, arm, forearm, armAxis, elbowAxis}, index) => {
      const sign = index === 0 ? 1 : -1;
      const thighRest = pelvis.quaternion.clone().multiply(thigh.quaternion);
      const shinRest = thighRest.clone().multiply(shin.quaternion);
      const footRest = shinRest.clone().multiply(foot.quaternion);
      const hip = thigh.position.clone().applyQuaternion(pelvisRotation).add(pelvisPosition);
      const ankle = thigh.position.clone().applyQuaternion(pelvis.quaternion).add(pelvis.position)
        .add(shin.position.clone().applyQuaternion(thighRest))
        .add(foot.position.clone().applyQuaternion(shinRest));
      const step = planted ? {forward:0,lift:0,pitch:0} : gaitSample(phase + index * .5,running);
      ankle.x += sign * .009;
      ankle.y += step.lift;
      ankle.z += step.forward;
      const a = shin.position.length(), b = foot.position.length();
      const line = ankle.sub(hip);
      const distance = THREE.MathUtils.clamp(line.length(), Math.abs(a-b)+.003,a+b-.006);
      line.normalize();
      const along = (a*a-b*b+distance*distance)/(2*distance);
      const pole = forward.clone().addScaledVector(line,-forward.dot(line)).normalize();
      const knee = line.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      const upper = pointAlong(thighRest,knee.clone());
      const lower = pointAlong(shinRest,line.multiplyScalar(distance).sub(knee));
      const sole = new THREE.Quaternion().setFromAxisAngle(right,step.pitch).multiply(footRest);
      record(thigh,pelvisRotation.clone().invert().multiply(upper));
      record(shin,upper.clone().invert().multiply(lower));
      record(foot,lower.clone().invert().multiply(sole));

      const swing = planted ? 0 : sign * Math.cos(cycle - .30);
      // Apply shoulder swing in rig space, then convert it to the arm's local basis.
      record(arm,arm.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(armAxis,swing*(running?.52:.29))));
      record(forearm,forearm.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(
        elbowAxis,
        -(running ? .64 : .16) + swing * (running?.15:.08))));
    });
  }
  const tracks = [...values].map(([bone, samples]) => new THREE.QuaternionKeyframeTrack(bone.name+".quaternion",times,samples));
  tracks.push(new THREE.VectorKeyframeTrack(pelvis.name+".position",times,positions));
  return new THREE.AnimationClip(name,duration,tracks);
}
