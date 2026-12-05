import * as THREE from "three";

const hull = new THREE.IcosahedronGeometry(1,1);
const plate = new THREE.BoxGeometry(1,1,1);
const nozzle = new THREE.CylinderGeometry(.48,.62,1,8);
const band = new THREE.TorusGeometry(.36,.064,5,14);
const finish = new THREE.MeshStandardMaterial({color:0x303a48,metalness:.72,roughness:.39});
const ceramic = new THREE.MeshStandardMaterial({color:0x827b69,metalness:.43,roughness:.47});
const vents = new THREE.MeshStandardMaterial({color:0x131923,metalness:.48,roughness:.56});
const sensor = new THREE.MeshBasicMaterial({color:0xff745b});
const jet = new THREE.MeshBasicMaterial({color:0x75bdfb});

export function buildMidtownDrone(type) {
  const assault = type === "assault";
  const root = new THREE.Group();
  const pods = [];
  const part = (parent,geometry,material,position,scale) => {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    parent.add(mesh);
    return mesh;
  };
  part(root,hull,finish,[0,0,0],[.89,.45,1.05]);
  part(root,plate,ceramic,[0,0,-.88],[.92,.25,.23]);
  const eye = part(root,plate,sensor,[0,.013,-1.009],[.65,.069,.04]);
  part(root,hull,vents,[0,-.29,-.18],[.61,.22,.75]);
  for (const side of [-1,1]) {
    const wing = part(root,plate,ceramic,[side*.65,.12,-.17],[.64,.12,.76]);
    wing.rotation.y=side*.29;
    const hinge=new THREE.Group();
    hinge.position.set(side*(assault?.91:.76),0,.19);
    root.add(hinge);
    pods.push(hinge);
    part(hinge,hull,finish,[0,0,0],[assault?.44:.35,.28,.61]);
    part(hinge,nozzle,vents,[0,-.22,.12],[.5,.27,.5]);
    const ring=part(hinge,band,ceramic,[0,-.34,.12],[.62,.62,.62]);
    ring.rotation.x=Math.PI/2;
    part(hinge,hull,jet,[0,-.36,.12],[.15,.12,.15]);
    if (assault) {
      const gun=part(root,nozzle,vents,[side*.52,-.21,-.77],[.27,.78,.27]);
      gun.rotation.x=-Math.PI/2;
      part(root,plate,ceramic,[side*.72,.11,.37],[.53,.2,.5]);
    }
  }
  if (assault) root.scale.setScalar(1.23);
  return {mesh:root,animate(time,side,telegraph,damaged) {
    eye.scale.x = .65*(1+telegraph*.35);
    eye.scale.y = .069*(1+telegraph*1.8);
    for (const [index,pod] of pods.entries()) pod.rotation.z = .14*Math.sin(time*6+index*1.7)+side*.19;
    root.rotation.z = damaged ? .12*Math.sin(time*48) : side*.075;
  }};
}
