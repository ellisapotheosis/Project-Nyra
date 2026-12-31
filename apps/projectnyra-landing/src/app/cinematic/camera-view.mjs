// AnimationMixer may skip writing an unchanged quaternion. Never apply pointer
// offsets to the animated camera itself, or repeated frames accumulate rotation.
export function applyCinematicView(camera,view,[x,y]){
  camera.updateWorldMatrix(true,false);
  view.copy(camera,false);
  camera.matrixWorld.decompose(view.position,view.quaternion,view.scale);
  view.rotateY(-x*.045);
  view.rotateX(-y*.035);
  view.updateMatrixWorld(true);
}
